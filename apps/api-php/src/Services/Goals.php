<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db, Ledger};
use Kkb\Http\ApiError;

/** 쓰기는 App의 지갑 잠금·멱등 트랜잭션 안에서 실행한다. 다른 회원 지갑은 잠그지 않는다. */
final class Goals
{
    public const TASKS = [
        'checkin' => ['출석하기', '#/', 1], 'game3' => ['미니게임 3판 끝내기', '#/play', 3],
        'quiz' => ['퀴즈 한 판 끝내기', '#/trivia', 1], 'video' => ['영상 보고 적립하기', '#/videos', 1],
        'auctionVisit' => ['무료 경매 참여하기', '#/live', 1], 'storeVisit' => ['매장 방문 도장 찍기', '#/stamps', 1],
    ];
    public const DAY = 86400000;
    private const ABC = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Ledger $ledger) {}

    public function enabled(): void
    {
        if ((int) $this->cfg->get('features.goals') !== 1) throw new ApiError(403, 'FEATURE_OFF', '지금은 쉬고 있는 기능이에요');
    }

    /** KST 자정·월요일 경계. 선택은 날짜만 사용하며 회원마다 달라지지 않는다. */
    public static function period(int $now): array
    {
        $day = Db::kstDay($now);
        $start = (int) Db::dtToMs("$day 00:00:00") - 32400000;
        $dow = (int) gmdate('N', intdiv($start + 32400000, 1000)) - 1;
        return ['day' => $day, 'start' => $start, 'end' => $start + self::DAY,
            'week' => Db::kstDay($start - $dow * self::DAY), 'weekStart' => $start - $dow * self::DAY,
            'weekEnd' => $start + (7 - $dow) * self::DAY];
    }

    public static function todayTasks(int $now): array
    {
        $pool = array_keys(self::TASKS);
        $offset = (int) floor(($now + 32400000) / self::DAY) % count($pool);
        return array_map(fn ($i) => $pool[($offset + $i) % count($pool)], range(0, 3));
    }

    public static function rule(mixed $metric): array
    {
        return match ($metric) {
            'games' => ['target' => 60, 'perMemberCap' => 30],
            'checkins' => ['target' => 10, 'perMemberCap' => 5],
            default => throw ApiError::badRequest('BAD_METRIC', '게임 판 수나 출석 수를 골라 주세요'),
        };
    }

    public static function progress(array $values, array $rule): array
    {
        $counts = array_map(fn ($n) => min($rule['perMemberCap'], max(0, (int) $n)), $values);
        $sum = array_sum($counts); $contributors = count(array_filter($counts, fn ($n) => $n > 0));
        return ['sum' => $sum, 'contributors' => $contributors, 'complete' => $contributors >= 2 && $sum >= $rule['target']];
    }

    private function count(string $sql, array $args): int { return (int) $this->db->one($sql, $args)['n']; }

    /** 완료한 서버 세션만 센다. 퀴즈는 게임 판 수에 중복 포함하지 않는다. */
    private function games(string $uid, int $start, int $end): int
    {
        return $this->count("SELECT COUNT(*) n FROM kg_minigame_sessions WHERE user_id = ? AND status = 'DONE' AND kind <> 'quiz' AND finished_at >= ? AND finished_at < ?", [$uid, Db::msToDt($start), Db::msToDt($end)]);
    }

    private function checkins(string $uid, int $start, int $end): int
    {
        return $this->count("SELECT COUNT(*) n FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE 'attendance:%' AND created_at >= ? AND created_at < ?", [$uid, Db::msToDt($start), Db::msToDt($end)]);
    }

    private function claimed(string $uid, string $kind, string $period): bool
    {
        return (bool) $this->db->one('SELECT 1 FROM kg_goal_claims WHERE user_id = ? AND kind = ? AND period_key = ?', [$uid, $kind, $period]);
    }

    public function daily(string $uid, ?int $now = null): array
    {
        $this->enabled(); $now ??= $this->db->nowMs(); $p = self::period($now);
        $args = [$uid, Db::msToDt($p['start']), Db::msToDt($p['end'])];
        $values = [
            'checkin' => $this->checkins($uid, $p['start'], $p['end']),
            'game3' => $this->games($uid, $p['start'], $p['end']),
            'quiz' => $this->count('SELECT COUNT(*) n FROM kg_quiz_runs WHERE user_id = ? AND finished_at >= ? AND finished_at < ?', $args)
                + $this->count("SELECT COUNT(*) n FROM kg_minigame_sessions WHERE user_id = ? AND kind = 'quiz' AND status = 'DONE' AND finished_at >= ? AND finished_at < ?", $args),
            'video' => $this->count("SELECT COUNT(*) n FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE 'video:done:%' AND created_at >= ? AND created_at < ?", $args),
            'auctionVisit' => $this->count('SELECT COUNT(*) n FROM kg_live_entries WHERE user_id = ? AND created_at >= ? AND created_at < ?', $args)
                + $this->count('SELECT COUNT(*) n FROM kg_bids WHERE member_id = ? AND auto = 0 AND created_at >= ? AND created_at < ?', $args)
                + $this->count('SELECT COUNT(*) n FROM kg_rounds WHERE user_id = ? AND created_at >= ? AND created_at < ?', $args),
            'storeVisit' => $this->count("SELECT COUNT(*) n FROM kg_mission_claims WHERE user_id = ? AND mission_id = 'stamp' AND period_key = ?", [$uid, $p['day']]),
        ];
        $tasks = array_map(function ($id) use ($values) {
            [$name, $href, $target] = self::TASKS[$id];
            return ['id' => $id, 'name' => $name, 'href' => $href, 'target' => $target, 'count' => min($target, $values[$id]), 'done' => $values[$id] >= $target];
        }, self::todayTasks($now));
        return ['day' => $p['day'], 'tasks' => $tasks, 'bonus' => $this->cfg->rule('goalDaily'), 'complete' => !in_array(false, array_column($tasks, 'done'), true), 'claimed' => $this->claimed($uid, 'daily', $p['day'])];
    }

    private function award(string $uid, string $kind, string $period, int $amount, int $now): array
    {
        $current = self::period($this->db->nowMs());
        if ($current[$kind === 'daily' ? 'day' : 'week'] !== $period) throw ApiError::conflict('PERIOD_ENDED', '기간이 바뀌었어요. 새로 확인해 주세요');
        if ($this->claimed($uid, $kind, $period)) throw ApiError::conflict('ALREADY_CLAIMED', '이미 받은 보상이에요');
        $got = $this->ledger->credit($uid, $amount, $kind === 'daily' ? '오늘의 목표 4개 완성' : '함께 모으기 완성', "goals:$kind:$period");
        if (Db::kstDay($this->db->nowMs()) !== $current['day']) throw ApiError::conflict('PERIOD_ENDED', '날짜가 바뀌었어요. 새로 확인해 주세요');
        // 고정 보상을 전부 줄 수 없으면 이번 요청을 롤백한다. 팀 보상은 이번 주 안에 다시 받는다.
        if ($got !== $amount) throw ApiError::conflict('DAILY_CAP', '오늘 적립 한도가 부족해요');
        $this->db->run('INSERT INTO kg_goal_claims (user_id, kind, period_key, credited, created_at) VALUES (?, ?, ?, ?, ?)', [$uid, $kind, $period, $got, Db::msToDt($now)]);
        return ['credited' => $got];
    }

    public function claimDaily(string $uid, array $body): array
    {
        $this->enabled(); ContextCards::only($body, []); $now = $this->db->nowMs(); $d = $this->daily($uid, $now);
        if (!$d['complete']) throw ApiError::conflict('NOT_DONE', '목표 4개를 모두 마쳐 주세요');
        return $this->award($uid, 'daily', $d['day'], $this->cfg->rule('goalDaily'), $now);
    }

    private function releaseOld(string $uid, string $week): void
    {
        $this->db->run('UPDATE kg_goal_members m JOIN kg_goal_teams t ON t.id = m.team_id SET m.active = 0 WHERE m.user_id = ? AND (t.week_start <> ? OR t.completed_at IS NOT NULL)', [$uid, $week]);
    }

    public function create(string $uid, array $body): array
    {
        $this->enabled(); ContextCards::only($body, ['metric']); self::rule($body['metric'] ?? null);
        $now = $this->db->nowMs(); $p = self::period($now); $this->releaseOld($uid, $p['week']);
        $this->mustBeFree($uid); $id = bin2hex(random_bytes(16));
        for ($try = 0; ; $try++) {
            $code = ''; for ($i = 0; $i < 8; $i++) $code .= self::ABC[random_int(0, strlen(self::ABC) - 1)];
            try {
                $this->db->run('INSERT INTO kg_goal_teams (id, code, week_start, metric, created_at) VALUES (?, ?, ?, ?, ?)', [$id, $code, $p['week'], $body['metric'], Db::msToDt($now)]); break;
            } catch (\PDOException $e) { if (($e->errorInfo[1] ?? 0) !== 1062 || $try >= 4) throw $e; }
        }
        $this->db->run('INSERT INTO kg_goal_members (team_id, user_id, joined_at) VALUES (?, ?, ?)', [$id, $uid, Db::msToDt($now)]);
        return $this->team($uid);
    }

    private function mustBeFree(string $uid): void
    {
        if ($this->db->one('SELECT 1 FROM kg_goal_members WHERE active_user = ? FOR UPDATE', [$uid])) throw ApiError::conflict('TEAM_ACTIVE', '진행 중인 팀에서 먼저 나와 주세요');
    }

    public function join(string $uid, array $body): array
    {
        $this->enabled(); ContextCards::only($body, ['code']); $code = $body['code'] ?? null;
        if (!is_string($code) || !preg_match('/^[' . self::ABC . ']{8}$/D', strtoupper($code))) throw ApiError::badRequest('BAD_CODE', '초대 코드 8자를 확인해 주세요');
        $now = $this->db->nowMs(); $p = self::period($now); $this->releaseOld($uid, $p['week']); $this->mustBeFree($uid);
        $t = $this->db->one('SELECT * FROM kg_goal_teams WHERE code = ? FOR UPDATE', [strtoupper($code)]);
        if (!$t || $t['week_start'] !== $p['week'] || $t['completed_at'] !== null) throw ApiError::notFound('참여할 수 없는 코드예요');
        if ($this->teamData($t)[1]['complete']) throw ApiError::conflict('TEAM_DONE', '이미 목표를 채운 팀이에요');
        if ($this->count('SELECT COUNT(*) n FROM kg_goal_members WHERE team_id = ? AND active = 1', [$t['id']]) >= 10) throw ApiError::conflict('TEAM_FULL', '팀은 10명까지예요');
        $this->db->run('INSERT INTO kg_goal_members (team_id, user_id, joined_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE active = 1, joined_at = VALUES(joined_at), contribution = 0', [$t['id'], $uid, Db::msToDt($now)]);
        return $this->team($uid);
    }

    /** 완성 때의 기여를 보관해 나간 사람도 그 주 안에는 받을 수 있다. */
    private function teamData(array $t): array
    {
        $p = self::period((int) Db::dtToMs($t['week_start'] . ' 00:00:00')); $rule = self::rule($t['metric']);
        $rows = $this->db->all('SELECT m.*, w.nickname FROM kg_goal_members m LEFT JOIN kg_reward_wallets w ON w.user_id = m.user_id WHERE m.team_id = ? ORDER BY m.joined_at, m.user_id', [$t['id']]);
        foreach ($rows as &$r) {
            if ($t['completed_at'] === null) {
                $start = max($p['weekStart'], (int) Db::dtToMs($r['joined_at']));
                $r['contribution'] = !(int) $r['active'] ? 0 : min($rule['perMemberCap'], $t['metric'] === 'games'
                    ? $this->games($r['user_id'], $start, $p['weekEnd']) : $this->checkins($r['user_id'], $start, $p['weekEnd']));
            } else $r['contribution'] = (int) $r['contribution'];
        }
        unset($r);
        return [$rows, self::progress(array_column($rows, 'contribution'), $rule), $rule];
    }

    public function team(string $uid): array
    {
        $this->enabled(); $p = self::period($this->db->nowMs());
        $t = $this->db->one('SELECT t.*, m.active FROM kg_goal_members m JOIN kg_goal_teams t ON t.id = m.team_id WHERE m.user_id = ? AND t.week_start = ? AND (m.active = 1 OR (t.completed_at IS NOT NULL AND m.contribution > 0)) ORDER BY m.active DESC, t.completed_at DESC LIMIT 1', [$uid, $p['week']]);
        $claimed = $this->claimed($uid, 'team', $p['week']);
        if (!$t) return ['team' => null, 'claimed' => $claimed, 'canClaim' => false];
        [$rows, $progress, $rule] = $this->teamData($t);
        $mine = array_values(array_filter($rows, fn ($r) => $r['user_id'] === $uid))[0];
        $earned = (bool) $this->db->one('SELECT 1 FROM kg_goal_members m JOIN kg_goal_teams t ON t.id = m.team_id WHERE m.user_id = ? AND t.week_start = ? AND t.completed_at IS NOT NULL AND m.contribution > 0 LIMIT 1', [$uid, $p['week']]);
        return ['canClaim' => !$claimed && ($earned || ($progress['complete'] && $mine['contribution'] > 0)),
            'team' => ['code' => $t['code'], 'week' => $p['week'], 'endsAt' => Db::iso($p['weekEnd']), 'metric' => $t['metric'],
            ...$rule, ...$progress, 'complete' => $t['completed_at'] !== null || $progress['complete'], 'bonus' => $this->cfg->rule('goalTeam'), 'active' => (bool) $t['active'], 'myContribution' => $mine['contribution'],
            'members' => array_values(array_map(fn ($r) => ['nickname' => $r['nickname'] ?? '회원', 'contribution' => $r['contribution']], array_filter($rows, fn ($r) => (int) $r['active'] || $r['contribution'] > 0)))], 'claimed' => $claimed];
    }

    public function claimTeam(string $uid, array $body): array
    {
        $this->enabled(); ContextCards::only($body, []); $now = $this->db->nowMs(); $p = self::period($now);
        if ($this->claimed($uid, 'team', $p['week'])) throw ApiError::conflict('ALREADY_CLAIMED', '이번 주 보상은 이미 받았어요');
        $t = $this->db->one('SELECT t.* FROM kg_goal_teams t JOIN kg_goal_members m ON m.team_id = t.id WHERE m.user_id = ? AND t.week_start = ? AND (m.active = 1 OR (t.completed_at IS NOT NULL AND m.contribution > 0)) ORDER BY t.completed_at DESC LIMIT 1 FOR UPDATE', [$uid, $p['week']]);
        if (!$t) throw ApiError::conflict('NOT_DONE', '참여한 팀이 없어요');
        [$rows, $progress] = $this->teamData($t);
        $mine = array_values(array_filter($rows, fn ($r) => $r['user_id'] === $uid))[0];
        if ((!$t['completed_at'] && !$progress['complete']) || $mine['contribution'] < 1) throw ApiError::conflict('NOT_DONE', '두 명 이상 힘을 모아 목표를 채워 주세요');
        if (!$t['completed_at']) $this->freeze($t['id'], $rows, $now);
        return $this->award($uid, 'team', $p['week'], $this->cfg->rule('goalTeam'), $now);
    }

    private function freeze(string $id, array $rows, int $now): void
    {
        foreach ($rows as $r) $this->db->run('UPDATE kg_goal_members SET contribution = ? WHERE team_id = ? AND user_id = ?', [$r['contribution'], $id, $r['user_id']]);
        $this->db->run('UPDATE kg_goal_teams SET completed_at = ? WHERE id = ?', [Db::msToDt($now), $id]);
    }

    public function leave(string $uid, array $body): array
    {
        $this->enabled(); ContextCards::only($body, []);
        $t = $this->db->one('SELECT t.* FROM kg_goal_teams t JOIN kg_goal_members m ON m.team_id = t.id WHERE m.active_user = ? FOR UPDATE', [$uid]);
        if ($t) {
            // 달성한 뒤 첫 수령 전에 나가더라도 다른 기여자의 보상은 보존한다.
            if (!$t['completed_at']) {
                [$rows, $progress] = $this->teamData($t);
                if ($progress['complete']) $this->freeze($t['id'], $rows, $this->db->nowMs());
            }
            $this->db->run('UPDATE kg_goal_members SET active = 0 WHERE team_id = ? AND user_id = ?', [$t['id'], $uid]);
        }
        return ['ok' => true];
    }

    public function clips(string $uid): array
    {
        $this->enabled(); $now = $this->db->nowMs();
        $rows = $this->db->all("SELECT i.id itemId, i.name, i.price, s.id storeId, s.name storeName, c.expires_at FROM kg_goal_clips c JOIN kg_store_items i ON i.id = c.item_id JOIN kg_stores s ON s.id = i.store_id WHERE c.user_id = ? AND c.expires_at > ? AND s.status = 'APPROVED' ORDER BY c.expires_at DESC, i.id LIMIT 20", [$uid, Db::msToDt($now)]);
        return ['rows' => array_map(function ($r) { $r['price'] = (int) $r['price']; $r['expiresAt'] = Db::iso(Db::dtToMs($r['expires_at'])); unset($r['expires_at']); return $r; }, $rows)];
    }

    public function clip(string $uid, array $body, bool $remove = false): array
    {
        $this->enabled(); ContextCards::only($body, ['itemId']); $id = $body['itemId'] ?? null;
        if (!is_string($id) || !preg_match('/^[A-Za-z0-9_-]{1,24}$/D', $id)) throw ApiError::badRequest('BAD_ITEM', '상품을 확인해 주세요');
        $now = $this->db->nowMs();
        $this->db->run('DELETE c FROM kg_goal_clips c LEFT JOIN kg_store_items i ON i.id = c.item_id LEFT JOIN kg_stores s ON s.id = i.store_id WHERE c.user_id = ? AND (c.expires_at <= ? OR i.id IS NULL OR s.id IS NULL OR s.status <> \'APPROVED\')', [$uid, Db::msToDt($now)]);
        if ($remove) $this->db->run('DELETE FROM kg_goal_clips WHERE user_id = ? AND item_id = ?', [$uid, $id]);
        else {
            $item = $this->db->one("SELECT i.id FROM kg_store_items i JOIN kg_stores s ON s.id = i.store_id WHERE i.id = ? AND s.status = 'APPROVED' FOR UPDATE", [$id]);
            if (!$item) throw ApiError::notFound('담을 수 없는 상품이에요');
            $id = $item['id'];
            if (!$this->db->one('SELECT 1 FROM kg_goal_clips WHERE user_id = ? AND item_id = ?', [$uid, $id])
                && $this->count('SELECT COUNT(*) n FROM kg_goal_clips WHERE user_id = ?', [$uid]) >= 20) throw ApiError::conflict('CLIP_LIMIT', '상품은 20개까지 담을 수 있어요');
            $this->db->run('INSERT INTO kg_goal_clips (user_id, item_id, expires_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE expires_at = VALUES(expires_at)', [$uid, $id, Db::msToDt($now + 7 * self::DAY)]);
        }
        return $this->clips($uid);
    }

    /** 두 지갑이 잠긴 계정 합치기 안에서 호출. 보상 이력은 합치고 옛 팀에서는 나간다. */
    public static function merge(Db $db, string $from, string $target): void
    {
        $db->all('SELECT t.id FROM kg_goal_teams t JOIN kg_goal_members m ON m.team_id = t.id WHERE m.user_id IN (?, ?) ORDER BY t.id FOR UPDATE', [$from, $target]);
        $db->run('INSERT IGNORE INTO kg_goal_claims (user_id, kind, period_key, credited, created_at) SELECT ?, kind, period_key, credited, created_at FROM kg_goal_claims WHERE user_id = ?', [$target, $from]);
        $db->run('DELETE FROM kg_goal_claims WHERE user_id = ?', [$from]);
        $db->run('INSERT INTO kg_goal_members (team_id, user_id, active, joined_at, contribution) SELECT m.team_id, ?, 0, m.joined_at, m.contribution FROM kg_goal_members m JOIN kg_goal_teams t ON t.id = m.team_id WHERE m.user_id = ? AND t.completed_at IS NOT NULL AND m.contribution > 0 ON DUPLICATE KEY UPDATE contribution = GREATEST(kg_goal_members.contribution, VALUES(contribution))', [$target, $from]);
        $db->run('DELETE FROM kg_goal_members WHERE user_id = ?', [$from]);
        $db->run('INSERT INTO kg_goal_clips (user_id, item_id, expires_at) SELECT ?, c.item_id, c.expires_at FROM kg_goal_clips c WHERE c.user_id = ? ON DUPLICATE KEY UPDATE expires_at = GREATEST(kg_goal_clips.expires_at, VALUES(expires_at))', [$target, $from]);
        $db->run('DELETE FROM kg_goal_clips WHERE user_id = ?', [$from]);
        $db->run('DELETE FROM kg_goal_clips WHERE user_id = ? AND expires_at <= ?', [$target, Db::msToDt($db->nowMs())]);
        foreach ($db->all('SELECT item_id FROM kg_goal_clips WHERE user_id = ? ORDER BY expires_at DESC, item_id LIMIT 100000 OFFSET 20', [$target]) as $r) $db->run('DELETE FROM kg_goal_clips WHERE user_id = ? AND item_id = ?', [$target, $r['item_id']]);
        // 합친 뒤 오늘 목표 보상이 전체·목표 적립 상한을 넘지 않도록 사용량도 보존한다.
        $db->run("INSERT INTO kg_daily_reward_counters (user_id, kst_date, counter, value) SELECT ?, c.kst_date, c.counter, c.value FROM kg_daily_reward_counters c WHERE c.user_id = ? AND c.counter IN ('earn_total','earn_goals') ON DUPLICATE KEY UPDATE value = kg_daily_reward_counters.value + VALUES(value)", [$target, $from]);
        $db->run("DELETE FROM kg_daily_reward_counters WHERE user_id = ? AND counter IN ('earn_total','earn_goals')", [$from]);
    }
}
