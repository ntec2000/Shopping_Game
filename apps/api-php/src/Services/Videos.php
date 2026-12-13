<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Ledger;

/**
 * 영상 시청 적립 (명세 4장). 클라이언트 누적값을 믿지 않는다:
 * 직전·현재 상태가 모두 playing이고, 위치 증가가 DB 서버 경과시간(+허용오차) 이내일 때만 그 구간을 인정한다.
 * 인정 구간은 영상별로 병합 저장해 다시 본 구간은 세지 않는다. 구간 병합과 포인트 지급은 같은 트랜잭션.
 */
final class Videos
{
    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Ledger $ledger) {}

    public function feed(string $userId): array
    {
        $rows = $this->db->all(
            "SELECT v.id, v.title, v.store_name, v.duration_ms, v.hls_url, v.campaign_id,
                    COALESCE((SELECT SUM(i.end_ms - i.start_ms) FROM kg_video_watch_intervals i WHERE i.video_id = v.id AND i.user_id = ?), 0) AS seen
             FROM kg_video_assets v
             WHERE v.status = 'PUBLISHED' AND (v.rights_expire_at IS NULL OR v.rights_expire_at > UTC_TIMESTAMP(3))
             ORDER BY (seen >= v.duration_ms - 1000), RAND(?) LIMIT 20", // GROUP BY 없음: ONLY_FULL_GROUP_BY 서버에서도 동작
            [$userId, crc32($userId . Db::kstDay($this->db->nowMs()))], // 사용자·날짜별 셔플, 미시청 우선
        );
        $done = array_flip(array_column($this->db->all("SELECT source_key FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE 'video:done:%'", [$userId]), 'source_key'));
        return array_map(fn ($r) => [
            'id' => $r['id'], 'title' => $r['title'], 'store' => $r['store_name'], 'durationMs' => (int) $r['duration_ms'],
            'hue' => crc32($r['id']) % 360, 'tag' => $r['campaign_id'] !== null ? '광고' : '영상', 'src' => $r['hls_url'],
            'ad' => $r['campaign_id'] !== null, 'rewarded' => isset($done["video:done:{$r['id']}"]),
        ], $rows);
    }

    public function start(string $userId, mixed $videoId): array
    {
        if (!is_string($videoId)) throw ApiError::badRequest('INVALID_VIDEO', '영상을 선택하세요');
        return $this->db->tx(function () use ($userId, $videoId) {
            $v = $this->db->one("SELECT id, duration_ms FROM kg_video_assets WHERE id = ? AND status = 'PUBLISHED'", [$videoId]);
            if (!$v) throw ApiError::notFound('없는 영상이에요');
            $this->ledger->lockWallet($userId);
            // 단일 활성 세션 lease: 새 세션이 시작되면 기존 세션은 종료 (다중 기기 동시 적립 방지)
            $this->db->run('UPDATE kg_video_sessions SET ended = 1 WHERE user_id = ? AND ended = 0', [$userId]);
            $id = Game::uuid();
            $this->db->run('INSERT INTO kg_video_sessions (id, user_id, video_id, last_seen_at) VALUES (?, ?, ?, UTC_TIMESTAMP(3))', [$id, $userId, $videoId]);
            $seen = (int) ($this->db->one('SELECT COALESCE(SUM(end_ms - start_ms), 0) s FROM kg_video_watch_intervals WHERE user_id = ? AND video_id = ?', [$userId, $videoId])['s']);
            return ['id' => $id, 'videoId' => $videoId, 'token' => $id, 'creditedMs' => $seen];
        });
    }

    public function heartbeat(string $userId, string $sessionId, array $in): array
    {
        $seq = $in['seq'] ?? null;
        $state = $in['state'] ?? null;
        $pos = $in['positionMs'] ?? null;
        if (!is_int($seq) || $seq < 1 || !is_int($pos) || $pos < 0 || !in_array($state, ['playing', 'paused', 'buffering', 'ended', 'seek', 'hidden'], true)) {
            throw ApiError::badRequest('INVALID_HEARTBEAT', '재생 정보가 올바르지 않아요');
        }
        return $this->db->tx(function () use ($userId, $sessionId, $seq, $state, $pos) {
            $s = $this->db->one('SELECT s.*, v.duration_ms, v.campaign_id, v.title FROM kg_video_sessions s JOIN kg_video_assets v ON v.id = s.video_id WHERE s.id = ? AND s.user_id = ? FOR UPDATE', [$sessionId, $userId]);
            if (!$s) throw ApiError::notFound('세션이 없어요');
            if ((int) $s['ended'] === 1) throw ApiError::conflict('SESSION_ENDED', '다른 화면에서 재생 중이에요');
            $w = $this->ledger->lockWallet($userId);
            if ($seq <= (int) $s['last_seq']) return $this->result($userId, 0, $s['video_id']); // 재전송·순번 역전: 적립 없음

            $now = $this->db->nowMs();
            $pos = min($pos, (int) $s['duration_ms']);
            $lastPos = (int) $s['last_position_ms'];
            $elapsed = $now - (int) Db::dtToMs($s['last_seen_at']);
            $gained = 0;
            $tol = (int) $this->cfg->get('video.toleranceMs');
            if ($s['last_state'] === 'playing' && in_array($state, ['playing', 'ended'], true)
                && $elapsed <= (int) $this->cfg->get('video.sessionIdleMs')) { // 오래 끊긴 구간은 불인정
                $dPos = $pos - $lastPos;
                if ($dPos > 0 && $dPos <= $elapsed + $tol) $gained = $this->addInterval($userId, $s['video_id'], $lastPos, $pos);
            }
            $this->db->run('UPDATE kg_video_sessions SET last_seq = ?, last_state = ?, last_position_ms = ?, last_seen_at = ? WHERE id = ?', [$seq, $state, $pos, Db::msToDt($now), $sessionId]);
            $credited = $gained > 0 ? $this->complete($userId, $s, Db::kstDay($now)) : 0;
            return $this->result($userId, $credited, $s['video_id']);
        });
    }

    public function end(string $userId, string $sessionId, mixed $pos): array
    {
        $s = $this->db->one('SELECT last_seq, ended, video_id FROM kg_video_sessions WHERE id = ? AND user_id = ?', [$sessionId, $userId]);
        if (!$s) throw ApiError::notFound('세션이 없어요');
        if ((int) $s['ended'] === 1) return $this->result($userId, 0, $s['video_id']);
        $r = $this->heartbeat($userId, $sessionId, ['seq' => (int) $s['last_seq'] + 1, 'state' => 'ended', 'positionMs' => is_int($pos) ? $pos : 0]);
        $this->db->run('UPDATE kg_video_sessions SET ended = 1 WHERE id = ? AND user_id = ?', [$sessionId, $userId]);
        return $r;
    }

    /** 새로 인정된 ms를 돌려준다. 기존 구간과 병합해 다시 저장. */
    private function addInterval(string $userId, string $videoId, int $start, int $end): int
    {
        $rows = $this->db->all('SELECT start_ms, end_ms FROM kg_video_watch_intervals WHERE user_id = ? AND video_id = ? FOR UPDATE', [$userId, $videoId]);
        $list = array_map(fn ($r) => [(int) $r['start_ms'], (int) $r['end_ms']], $rows);
        $before = array_sum(array_map(fn ($x) => $x[1] - $x[0], $list));
        $merged = self::merge([...$list, [$start, $end]]);
        $after = array_sum(array_map(fn ($x) => $x[1] - $x[0], $merged));
        if ($after === $before) return 0;
        $this->db->run('DELETE FROM kg_video_watch_intervals WHERE user_id = ? AND video_id = ?', [$userId, $videoId]);
        foreach ($merged as [$s, $e]) $this->db->run('INSERT INTO kg_video_watch_intervals (user_id, video_id, start_ms, end_ms) VALUES (?, ?, ?, ?)', [$userId, $videoId, $s, $e]);
        return $after - $before;
    }

    /** @param list<array{0:int,1:int}> $list */
    public static function merge(array $list): array
    {
        usort($list, fn ($a, $b) => $a[0] <=> $b[0]);
        $out = [];
        foreach ($list as [$s, $e]) {
            if ($e <= $s) continue;
            $n = count($out);
            if ($n && $s <= $out[$n - 1][1]) $out[$n - 1][1] = max($out[$n - 1][1], $e);
            else $out[] = [$s, $e];
        }
        return $out;
    }

    /** 이 영상을 completePermille(90%) 넘게 봤으면 한 번만 적립 (광고 영상은 더 많이). 하루 dailyLimit편. */
    private function complete(string $userId, array $s, string $day): int
    {
        $key = "video:done:{$s['video_id']}";
        if ($this->db->one('SELECT 1 FROM kg_reward_ledger WHERE user_id = ? AND source_key = ?', [$userId, $key])) return 0;
        $seen = (int) $this->db->one('SELECT COALESCE(SUM(end_ms - start_ms), 0) s FROM kg_video_watch_intervals WHERE user_id = ? AND video_id = ?', [$userId, $s['video_id']])['s'];
        if ($seen * 1000 < (int) $s['duration_ms'] * (int) $this->cfg->get('video.completePermille')) return 0;
        if ($this->ledger->counter($userId, $day, 'video_done') >= (int) $this->cfg->get('video.dailyLimit')) return 0;
        $ad = $s['campaign_id'] !== null;
        $got = $this->ledger->credit($userId, (int) $this->cfg->get($ad ? 'video.adPoints' : 'video.points'), ($ad ? '광고 영상 시청: ' : '영상 시청: ') . mb_substr((string) $s['title'], 0, 40), $key);
        if ($got > 0) $this->ledger->bump($userId, $day, 'video_done');
        return $got;
    }

    private function result(string $userId, int $credited, ?string $videoId = null): array
    {
        $day = Db::kstDay($this->db->nowMs());
        $w = $this->db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$userId]);
        $done = (int) ($this->db->one('SELECT value FROM kg_daily_reward_counters WHERE user_id = ? AND kst_date = ? AND counter = ?', [$userId, $day, 'video_done'])['value'] ?? 0);
        $limit = (int) $this->cfg->get('video.dailyLimit');
        return [
            'credited' => $credited, 'points' => (int) $w['balance'], 'limitReached' => $done >= $limit,
            'rewarded' => $videoId !== null && (bool) $this->db->one('SELECT 1 FROM kg_reward_ledger WHERE user_id = ? AND source_key = ?', [$userId, "video:done:$videoId"]),
            'summary' => ['todayVideos' => $done, 'dailyLimit' => $limit, 'points' => (int) $this->cfg->get('video.points'), 'adPoints' => (int) $this->cfg->get('video.adPoints')],
        ];
    }
}
