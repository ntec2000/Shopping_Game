<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db};

/**
 * 커뮤니티 활동(게시판·모임·스토리의 글과 댓글) 순위와 배지 숫자. 원장의 활동 줄(evt:회원:종류:번호)만 센다.
 * 같은 일은 원장에 한 번만 남고 하루 횟수(eventDaily)를 넘긴 것은 남지 않으므로, 여기서도 두 번 세지 않는다.
 * 새 표가 없고 지난 기록도 그대로 센다. 순위와 배지로는 포인트를 주지 않는다.
 */
final class BoardRank
{
    /** 순위 점수: 누르기만 하는 좋아요는 세지 않는다 */
    public const SCORE = ['post' => 2, 'media' => 3, 'blog' => 5, 'comment' => 1];
    private const HIDE = 'hide-marks', TOP = 10;

    public function __construct(private readonly Db $db, private readonly Config $cfg) {}

    /** 원장 줄의 활동 종류. 회원 번호에는 ':'가 없다 */
    private static function kind(string $l): string { return "SUBSTRING_INDEX(SUBSTRING_INDEX($l.source_key, ':', 3), ':', -1)"; }

    /** 배지 숫자. 날짜는 한국 시간 */
    public function counts(string $u): array
    {
        $k = self::kind('l');
        $r = $this->db->one("SELECT COALESCE(SUM($k <> 'comment'), 0) posts, COALESCE(SUM($k = 'media'), 0) photoPosts, COALESCE(SUM($k = 'blog'), 0) longPosts, COALESCE(SUM($k = 'comment'), 0) comments,
                COUNT(DISTINCT DATE(l.created_at + INTERVAL 9 HOUR)) boardDays
            FROM kg_reward_ledger l WHERE l.user_id = ? AND l.source_key LIKE 'evt:%' AND l.amount > 0 AND $k IN ('post','media','blog','comment')", [$u]);
        return array_map('intval', $r);
    }

    /** 활동 점수 합 (원장 l) */
    private static function score(): string
    {
        $case = 'CASE ' . self::kind('l');
        foreach (self::SCORE as $kind => $n) $case .= " WHEN '$kind' THEN $n";
        return "SUM($case ELSE 0 END)";
    }

    /**
     * 모두의 순위표: 앞 10명과 점수마다 몇 명인지. 원장을 넓게 읽어서 오늘은 1분, 이번 주·달은 5분마다만 새로 센다.
     * 여럿이 한꺼번에 열어도 한 요청만 세고 나머지는 앞에 센 것을 본다.
     */
    private function board(string $period, string $start): array
    {
        $key = "boardrank.$period"; $now = intdiv($this->db->nowMs(), 1000);
        $read = function () use ($key, $start) { $c = json_decode((string) ($this->db->one('SELECT config_value FROM kg_app_config WHERE config_key = ?', [$key])['config_value'] ?? ''), true); return is_array($c) && ($c['start'] ?? '') === $start ? $c : null; };
        $had = $read(); if ($had && $had['until'] > $now) return $had;
        $got = (int) ($this->db->one('SELECT GET_LOCK(?, ?) g', ["kg-$key", $had ? 0 : 5])['g'] ?? 0) === 1;
        if (!$got && $had) return $had;
        try {
            $new = $read(); if ($new && $new['until'] > $now) return $new;
            $rows = $this->db->all('SELECT l.user_id u, ' . self::score() . " s FROM kg_reward_ledger l
                WHERE l.created_at >= ? AND l.source_key LIKE 'evt:%' AND l.amount > 0 AND " . self::kind('l') . " IN ('post','media','blog','comment')
                    AND NOT EXISTS (SELECT 1 FROM kg_profile_items p WHERE p.user_id = l.user_id AND p.item_id = ?)
                GROUP BY l.user_id ORDER BY s DESC, MAX(l.created_at), l.user_id", [Extras::since($start), self::HIDE]);
            $hist = []; foreach ($rows as $r) $hist[(int) $r['s']] = ($hist[(int) $r['s']] ?? 0) + 1;
            $new = ['start' => $start, 'until' => $now + ($period === 'day' ? 60 : 300), 'top' => array_map(fn ($r) => [$r['u'], (int) $r['s']], array_slice($rows, 0, self::TOP)), 'hist' => array_map(null, array_keys($hist), array_values($hist))];
            $this->db->run("REPLACE INTO kg_app_config (config_key, config_value, policy_version) VALUES (?, ?, 'boardrank')", [$key, json_encode($new)]);
            return $new;
        } finally { if ($got) $this->db->one('SELECT RELEASE_LOCK(?) r', ["kg-$key"]); }
    }

    /** @param string $period day(오늘)|week(월요일부터)|month(1일부터). 같은 점수는 같은 순위. 계급을 숨긴 회원은 순위표에 나오지 않는다 */
    public function ranking(string $u, string $period = 'week'): array
    {
        if (!in_array($period, ['day', 'week', 'month'], true)) $period = 'week';
        $start = Extras::periodStart(Db::kstDay($this->db->nowMs()), $period);
        $board = $this->board($period, $start); $place = fn (int $s): int => 1 + array_sum(array_map(fn ($x) => $x[0] > $s ? $x[1] : 0, $board['hist']));
        $mine = (int) ($this->db->one('SELECT COALESCE(' . self::score() . ", 0) s FROM kg_reward_ledger l WHERE l.user_id = ? AND l.created_at >= ? AND l.source_key LIKE 'evt:%' AND l.amount > 0", [$u, Extras::since($start)])['s'] ?? 0);
        $ids = array_column($board['top'], 0); $in = implode(',', array_fill(0, count($ids) + 1, '?')); $people = [];
        // 표를 센 뒤에 숨기거나 탈퇴한 회원은 바로 뺀다
        foreach ($this->db->all("SELECT a.user_id u, w.nickname n FROM kg_accounts a LEFT JOIN kg_reward_wallets w ON w.user_id = a.user_id
            WHERE a.user_id IN ($in) AND a.token_version <> 0 AND NOT EXISTS (SELECT 1 FROM kg_profile_items p WHERE p.user_id = a.user_id AND p.item_id = ?)", [...$ids, $u, self::HIDE]) as $r) $people[$r['u']] = $r['n'];
        $levels = $this->levels([...$ids, $u]); $top = [];
        foreach ($board['top'] as [$id, $s]) if (array_key_exists($id, $people)) $top[] = ['rank' => $place($s), 'name' => $people[$id] ?? Extras::mask($id), 'level' => $levels[$id] ?? 0, 'score' => $s, 'me' => $id === $u];
        return ['period' => $period, 'since' => $start, 'score' => self::SCORE, 'top' => $top, 'me' => ['score' => $mine, 'rank' => $mine > 0 ? $place($mine) : null, 'level' => $levels[$u] ?? 0]];
    }

    /** 계급 번호(이등병 0 ~ 대장 18). 이름 옆 계급과 같은 규칙 */
    private function levels(array $ids): array
    {
        $ranks = new Ranks($this->db, $this->cfg); $out = [];
        foreach ($this->db->all("SELECT l.user_id u, COALESCE(SUM(CASE WHEN " . Ranks::counted('l') . " THEN l.amount END), 0) earned,
                MAX(CASE WHEN l.source_key LIKE 'promo:%' THEN CAST(SUBSTRING(l.source_key, 7) AS UNSIGNED) END) kept
            FROM kg_reward_ledger l WHERE l.user_id IN (" . implode(',', array_fill(0, count($ids), '?')) . ') GROUP BY l.user_id', $ids) as $r) $out[$r['u']] = $ranks->of((int) $r['earned'], (int) $r['kept']);
        return $out;
    }
}
