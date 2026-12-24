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
    /** 공개 중이고 권리·광고 기간이 남은 영상. 운영에서는 실제 파일이 있는 영상만 */
    private const OPEN = "v.status = 'PUBLISHED' AND (v.rights_expire_at IS NULL OR v.rights_expire_at > UTC_TIMESTAMP(3))";
    public bool $needFile = false;
    /** 영상 파일 폴더 (/www/video_clips). 화면 주소는 /video_clips/파일 */
    public string $dir = '';

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Ledger $ledger) {}

    public string $blockKey = '';

    public function blocked(string $reason): int
    {
        $ip = $_SERVER['REMOTE_ADDR'] ?? '';
        $hash = strlen($this->blockKey) >= 32 && filter_var($ip, FILTER_VALIDATE_IP)
            ? hash_hmac('sha256', 'reward-block|'.$ip, $this->blockKey) : null;
        $this->db->run('INSERT INTO kg_reward_blocks (at_ms,reason,ip_hash) VALUES (?,?,?)', [$this->db->nowMs(),$reason,$hash]);
        return 0;
    }

    public function blocks(): array
    {
        $rows = $this->db->all('SELECT at_ms,reason,ip_hash FROM kg_reward_blocks WHERE at_ms>=? ORDER BY at_ms DESC,id DESC LIMIT 100',
            [$this->db->nowMs()-30*86400000]);
        return ['rows'=>array_map(fn($r)=>['at'=>(int)$r['at_ms'],'reason'=>$r['reason'],'ipHash'=>$r['ip_hash']], $rows)];
    }

    private function open(): string { return self::OPEN . ($this->needFile ? ' AND v.hls_url IS NOT NULL' : ''); }

    /** 관리자: 등록한 영상(본 사람 수·지급 포인트)과 폴더에 있는 파일 */
    public function adminList(): array
    {
        $paid = [];
        foreach ($this->db->all("SELECT source_key, COUNT(*) AS n, SUM(amount) AS p FROM kg_reward_ledger WHERE source_key LIKE 'video:done:%' GROUP BY source_key") as $r) $paid[$r['source_key']] = $r;
        return [
            'videos' => array_map(fn ($v) => $v + ['viewers' => (int) ($paid["video:done:{$v['id']}"]['n'] ?? 0), 'paid' => (int) ($paid["video:done:{$v['id']}"]['p'] ?? 0)],
                $this->db->all("SELECT id, title, store_name, duration_ms, hls_url, campaign_id IS NOT NULL AS ad, status, rights_expire_at FROM kg_video_assets WHERE NOT (hls_url IS NULL AND status = 'BLOCKED') ORDER BY created_at DESC, id LIMIT 300")),
            'files' => array_values(array_filter(array_map('basename', array_merge(glob($this->dir . '/*.mp4') ?: [], glob($this->dir . '/*.webm') ?: [])), fn ($f) => preg_match('/^[A-Za-z0-9_-]{1,80}\.(?:mp4|webm)$/D', $f) === 1)),
        ];
    }

    /** 관리자: 폴더에 올린 mp4를 등록하거나 고친다. 같은 파일은 한 번만 등록된다 */
    public function adminSave(array $b, ?string $endsAtUtc): array
    {
        $bad = fn (string $m) => ApiError::badRequest('BAD_VIDEO', $m);
        $file = $b['file'] ?? null; $title = $b['title'] ?? null; $store = $b['store'] ?? null; $ms = $b['durationMs'] ?? null;
        if (!is_string($file) || preg_match('/^[A-Za-z0-9_-]{1,80}\.(?:mp4|webm)$/D', $file) !== 1 || !is_file("$this->dir/$file")) throw $bad('영상 파일을 골라 주세요');
        if (!is_string($title) || trim($title) === '' || mb_strlen(trim($title)) > 100) throw $bad('제목은 1~100자예요');
        if (!is_string($store) || trim($store) === '' || mb_strlen(trim($store)) > 60) throw $bad('매장·광고주 이름은 1~60자예요');
        if (!is_int($ms) || $ms < 5000 || $ms > 600000) throw $bad('영상 길이는 5초~10분이어야 해요');
        if (($b['rights'] ?? null) !== true) throw $bad('영상을 써도 되는 권리를 확인해 주세요');
        $hash = hash_file('sha256', "$this->dir/$file");
        $this->db->run("INSERT INTO kg_video_assets (id, title, store_name, duration_ms, hls_url, content_hash, campaign_id, status, rights_expire_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'PUBLISHED', ?)
            ON DUPLICATE KEY UPDATE title = VALUES(title), store_name = VALUES(store_name), duration_ms = VALUES(duration_ms), hls_url = VALUES(hls_url), campaign_id = VALUES(campaign_id), status = 'PUBLISHED', rights_expire_at = VALUES(rights_expire_at)",
            ['vc-' . substr($hash, 0, 16), trim($title), trim($store), $ms, "/video_clips/$file", $hash, ($b['ad'] ?? null) === true ? 'ad' : null, $endsAtUtc]);
        $this->db->run("UPDATE kg_video_assets SET status = 'BLOCKED' WHERE hls_url = ? AND content_hash <> ?", ["/video_clips/$file", $hash]); // 같은 이름으로 파일을 바꾸면 예전 영상은 내린다
        return ['ok' => true, 'id' => 'vc-' . substr($hash, 0, 16), 'file' => $file, 'title' => trim($title), 'ad' => ($b['ad'] ?? null) === true];
    }

    /**
     * 공개 중인 영상 파일을 2MB씩 보낸다(브라우저가 이어서 다시 부른다). 톡 서버에는 /video_clips 웹 폴더가 없어 여기서 내보낸다.
     * 등록하고 공개한 파일만: 폴더에 있어도 내린 영상은 404
     */
    public function file(string $name, ?string $range): array
    {
        $path = "$this->dir/$name";
        if (!$this->db->one("SELECT 1 FROM kg_video_assets v WHERE v.hls_url = ? AND {$this->open()} LIMIT 1", ["/video_clips/$name"]) || !is_file($path)) throw ApiError::notFound('없는 영상이에요');
        $size = (int) filesize($path); $from = 0; $to = $size - 1;
        $head = ['Content-Type' => str_ends_with($name, '.webm') ? 'video/webm' : 'video/mp4', 'Accept-Ranges' => 'bytes', 'Cache-Control' => 'public, max-age=86400'];
        if ($range !== null && $range !== '') {
            if (preg_match('/^bytes=(\d{0,12})-(\d{0,12})$/D', trim($range), $m) !== 1 || $m[1] . $m[2] === '') return [416, ['code' => 'RANGE', 'message' => '영상 구간을 확인해 주세요'], ['Content-Range' => "bytes */$size"]];
            if ($m[1] === '') $from = max(0, $size - (int) $m[2]); else { $from = (int) $m[1]; if ($m[2] !== '') $to = min($to, (int) $m[2]); }
            if ($from > $to) return [416, ['code' => 'RANGE', 'message' => '영상 구간을 확인해 주세요'], ['Content-Range' => "bytes */$size"]];
            $to = min($to, $from + 2097151); $head['Content-Range'] = "bytes $from-$to/$size";
        }
        $head['Content-Length'] = (string) ($to - $from + 1);
        return [isset($head['Content-Range']) ? 206 : 200, static function () use ($path, $from, $to) {
            $f = fopen($path, 'rb'); if (!$f) return; fseek($f, $from);
            for ($left = $to - $from + 1; $left > 0 && !feof($f) && !connection_aborted(); $left -= 65536) { echo fread($f, min(65536, $left)); flush(); }
            fclose($f);
        }, $head];
    }

    /** 앱 안 관리자 화면: 영상 목록·올리기·공개·SNS 링크. 보기는 관리자, 바꾸기는 총관리자만 */
    public function manage(string $uid, Mall $mall, ?array $b = null): array
    {
        $me = $mall->admin($uid, $b !== null); $ads = new VideoAds($this->db);
        if ($b !== null) switch ($b['do'] ?? null) {
            case 'upload':
                $op = $b['op'] ?? null; $id = $b['id'] ?? '';
                if (!in_array($op, ['start', 'append', 'status', 'finish'], true) || !is_string($id)) throw ApiError::badRequest('BAD_VIDEO', '올리기 요청을 확인해 주세요');
                $out = (new VideoUpload($this->dir))->handle($id, $op, $b);
                if ($op === 'finish') VideoAds::log($this->db, $me, 'video.upload', $out);
                return $out;
            case 'save':
                $link = VideoAds::checkLink($b['href'] ?? '', $b['spot'] ?? '');
                $out = $this->adminSave(['ad' => true] + $b, null); $ads->setLink($me, $out['id'], $link);
                break;
            case 'toggle': $id = (string) ($b['id'] ?? ''); $this->adminToggle($id, $b['on'] ?? null); VideoAds::log($this->db, $me, 'video.toggle', ['id' => $id, 'on' => $b['on']]); break;
            case 'delete': $id = (string) ($b['id'] ?? ''); $this->adminDelete($id); $ads->dropLink($me, $id); break;
            case 'sns': $ads->setSns($me, $b['list'] ?? null); break;
            default: throw ApiError::badRequest('INVALID_REQUEST', '할 일을 확인해 주세요');
        }
        $links = $ads->links(); $x = $this->adminList();
        return ['videos' => array_map(fn ($v) => $v + ($links[$v['id']] ?? ['href' => '', 'spot' => '']), $x['videos']), 'files' => $x['files'], 'sns' => $ads->sns(true)];
    }

    /** 영상 지우기: 파일을 지우고 목록에서 뺀다. 이미 준 포인트와 시청 기록은 남는다(같은 파일을 다시 올려도 두 번 주지 않게) */
    public function adminDelete(string $id): void
    {
        $v = $this->db->one('SELECT hls_url FROM kg_video_assets WHERE id = ?', [$id]);
        if (!$v) throw ApiError::notFound('없는 영상이에요');
        $name = preg_match('#^/video_clips/([A-Za-z0-9_-]{1,80}\.(?:mp4|webm))$#D', (string) $v['hls_url'], $m) === 1 ? $m[1] : null;
        if ($name !== null && is_file("$this->dir/$name") && !@unlink("$this->dir/$name")) throw new ApiError(503, 'VIDEO_IO', '영상 파일을 지우지 못했어요. 잠시 뒤 다시 해 주세요');
        $this->db->run("UPDATE kg_video_assets SET status = 'BLOCKED', hls_url = NULL WHERE id = ?" . ($name !== null ? ' OR hls_url = ?' : ''), $name !== null ? [$id, "/video_clips/$name"] : [$id]);
    }

    public const LINK_SECONDS = 10;
    /** 회원에게: 링크 광고 목록과 받을 포인트, 이미 받은 것 */
    public function linkAds(string $uid): array
    {
        $done = array_flip(array_column($this->db->all("SELECT source_key FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE 'video:done:sns-%'", [$uid]), 'source_key'));
        return ['seconds' => self::LINK_SECONDS, 'points' => (int) $this->cfg->get('video.adPoints'),
            'list' => array_map(fn ($x) => $x + ['rewarded' => isset($done["video:done:{$x['id']}"])], (new VideoAds($this->db))->sns())];
    }
    /** 링크 광고의 글을 10초 봤는지. 시작 시각은 서버가 적는다. 한 사람에 타이머 하나, 한 링크에 한 번, 하루 편수는 올린 영상과 함께 센다 */
    public function linkAd(string $uid, mixed $id, bool $finish): array
    {
        $ad = null; foreach ((new VideoAds($this->db))->sns() as $x) if ($x['id'] === $id && $x['text'] !== '') $ad = $x;
        if ($ad === null) throw ApiError::notFound('지금 없는 광고예요');
        $k = 'vt:' . substr(hash('sha256', "$uid|link"), 0, 33); $tag = crc32($ad['id']) & 0x7fffffff; $key = "video:done:{$ad['id']}";
        return $this->db->tx(function () use ($uid, $ad, $finish, $k, $tag, $key) {
            if (!$finish) {
                $this->db->run('DELETE FROM kg_rate_limits WHERE user_id = ?', [$k]);
                $this->db->run('INSERT INTO kg_rate_limits (user_id, window_start, hits) VALUES (?, UTC_TIMESTAMP(), ?)', [$k, $tag]);
                return ['seconds' => self::LINK_SECONDS];
            }
            $row = $this->db->one('SELECT TIMESTAMPDIFF(SECOND, window_start, UTC_TIMESTAMP()) s, hits FROM kg_rate_limits WHERE user_id = ? ORDER BY window_start DESC LIMIT 1 FOR UPDATE', [$k]);
            if ($row === null || (int) $row['s'] > 1800 || (int) $row['hits'] !== $tag) throw ApiError::badRequest('AD_NOT_STARTED', '광고 화면을 다시 열어 주세요');
            if ((int) $row['s'] < self::LINK_SECONDS) throw ApiError::badRequest('AD_TOO_SOON', '광고를 끝까지 봐 주세요');
            $this->db->run('DELETE FROM kg_rate_limits WHERE user_id = ?', [$k]);
            $day = Db::kstDay($this->db->nowMs()); $got = 0;
            $had = $this->db->one('SELECT 1 FROM kg_reward_ledger WHERE user_id = ? AND source_key = ?', [$uid, $key]) !== null;
            if (!$had && $this->ledger->counter($uid, $day, 'video_done') < (int) $this->cfg->get('video.dailyLimit')) {
                $got = $this->ledger->credit($uid, (int) $this->cfg->get('video.adPoints'), '광고 보기: ' . mb_substr($ad['title'], 0, 40), $key);
                if ($got > 0) $this->ledger->bump($uid, $day, 'video_done');
            }
            return $this->result($uid, $got, $ad['id']);
        });
    }

    public function adminToggle(string $id, mixed $on): array
    {
        if (!is_bool($on)) throw ApiError::badRequest('BAD_VIDEO', '공개 여부를 골라 주세요');
        if (!$this->db->one('SELECT 1 FROM kg_video_assets WHERE id = ?', [$id])) throw ApiError::notFound('없는 영상이에요');
        $this->db->run('UPDATE kg_video_assets SET status = ? WHERE id = ?', [$on ? 'PUBLISHED' : 'BLOCKED', $id]);
        return ['ok' => true, 'id' => $id, 'on' => $on];
    }

    public function feed(string $userId): array
    {
        $rows = $this->db->all(
            "SELECT v.id, v.title, v.store_name, v.duration_ms, v.hls_url, v.campaign_id,
                    COALESCE((SELECT SUM(i.end_ms - i.start_ms) FROM kg_video_watch_intervals i WHERE i.video_id = v.id AND i.user_id = ?), 0) AS seen
             FROM kg_video_assets v
             WHERE {$this->open()}
             ORDER BY (seen >= v.duration_ms - 1000), v.campaign_id IS NULL, RAND(?) LIMIT 20", // GROUP BY 없음: ONLY_FULL_GROUP_BY 서버에서도 동작
            [$userId, crc32($userId . Db::kstDay($this->db->nowMs()))], // 사용자·날짜별 셔플, 미시청·광고 우선
        );
        $done = array_flip(array_column($this->db->all("SELECT source_key FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE 'video:done:%'", [$userId]), 'source_key'));
        $links = (new VideoAds($this->db))->links();
        return array_map(fn ($r) => [
            'href' => $links[$r['id']]['href'] ?? '', 'spot' => $links[$r['id']]['spot'] ?? '',
            'id' => $r['id'], 'title' => $r['title'], 'store' => $r['store_name'], 'durationMs' => (int) $r['duration_ms'],
            'hue' => crc32($r['id']) % 360, 'tag' => $r['campaign_id'] !== null ? '광고' : '영상', 'src' => $r['hls_url'],
            'ad' => $r['campaign_id'] !== null, 'rewarded' => isset($done["video:done:{$r['id']}"]),
        ], $rows);
    }

    public function start(string $userId, mixed $videoId): array
    {
        if (!is_string($videoId)) throw ApiError::badRequest('INVALID_VIDEO', '영상을 선택하세요');
        return $this->db->tx(function () use ($userId, $videoId) {
            $v = $this->db->one("SELECT v.id FROM kg_video_assets v WHERE v.id = ? AND {$this->open()}", [$videoId]);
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
            // start() also locks the wallet before changing sessions. Keep the same
            // order here so concurrent starts and heartbeats cannot deadlock.
            $this->ledger->lockWallet($userId);
            $s = $this->db->one('SELECT s.*, v.duration_ms, v.campaign_id, v.title FROM kg_video_sessions s JOIN kg_video_assets v ON v.id = s.video_id WHERE s.id = ? AND s.user_id = ? FOR UPDATE', [$sessionId, $userId]);
            if (!$s) throw ApiError::notFound('세션이 없어요');
            if ((int) $s['ended'] === 1) throw ApiError::conflict('SESSION_ENDED', '다른 화면에서 재생 중이에요');
            if ($seq <= (int) $s['last_seq']) return $this->result($userId, $this->blocked('REPLAY'), $s['video_id']); // 재전송·순번 역전: 적립 없음

            $now = $this->db->nowMs();
            $pos = min($pos, (int) $s['duration_ms']);
            $lastPos = (int) $s['last_position_ms'];
            $elapsed = $now - (int) Db::dtToMs($s['last_seen_at']);
            $gained = 0;
            $tol = (int) $this->cfg->get('video.toleranceMs');
            if ($s['last_state'] === 'playing' && in_array($state, ['playing', 'ended'], true)
                && $elapsed <= (int) $this->cfg->get('video.sessionIdleMs')) { // 오래 끊긴 구간은 불인정
                $dPos = $pos - $lastPos;
                if ($dPos > $elapsed + $tol) $this->blocked('POSITION_JUMP');
                elseif ($dPos > 0 && $elapsed > 0) $gained = $this->addInterval($userId, $s['video_id'], $lastPos, min($pos, $lastPos+$elapsed));
            }
            $this->db->run('UPDATE kg_video_sessions SET ended = ?, last_seq = ?, last_state = ?, last_position_ms = ?, last_seen_at = ? WHERE id = ?', [(int)($state === 'ended'), $seq, $state, $pos, Db::msToDt($now), $sessionId]);
            // 광고는 끝까지 재생한 순간에만 준다. 90% 기준은 버퍼링으로 끊긴 몇 초를 봐주는 여유다
            $credited = ($s['campaign_id'] !== null ? $state === 'ended' && $pos * 1000 >= (int) $s['duration_ms'] * (int) $this->cfg->get('video.completePermille') : $gained > 0) ? $this->complete($userId, $s, Db::kstDay($now)) : 0;
            return $this->result($userId, $credited, $s['video_id']);
        });
    }

    public function end(string $userId, string $sessionId, mixed $pos): array
    {
        $s = $this->db->one('SELECT last_seq, ended, video_id FROM kg_video_sessions WHERE id = ? AND user_id = ?', [$sessionId, $userId]);
        if (!$s) throw ApiError::notFound('세션이 없어요');
        if ((int) $s['ended'] === 1) return $this->result($userId, $this->blocked('SESSION_ENDED'), $s['video_id']);
        $r = $this->heartbeat($userId, $sessionId, ['seq' => (int) $s['last_seq'] + 1, 'state' => 'ended', 'positionMs' => is_int($pos) ? $pos : 0]);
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
        if (!$this->db->one("SELECT 1 FROM kg_video_assets v WHERE v.id = ? AND {$this->open()}", [$s['video_id']])) return 0; // 보는 중에 내리거나 기간이 끝난 영상
        if ($this->db->one('SELECT 1 FROM kg_reward_ledger WHERE user_id = ? AND source_key = ?', [$userId, $key])) return $this->blocked('ALREADY_REWARDED');
        $seen = (int) $this->db->one('SELECT COALESCE(SUM(end_ms - start_ms), 0) s FROM kg_video_watch_intervals WHERE user_id = ? AND video_id = ?', [$userId, $s['video_id']])['s'];
        if ($seen * 1000 < (int) $s['duration_ms'] * (int) $this->cfg->get('video.completePermille')) return 0;
        if ($this->ledger->counter($userId, $day, 'video_done') >= (int) $this->cfg->get('video.dailyLimit')) return $this->blocked('DAILY_LIMIT');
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
