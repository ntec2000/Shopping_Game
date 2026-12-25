<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db};
use Kkb\Http\ApiError;

/**
 * 수집 배지용 내 기록 숫자. 포인트는 주지 않고 화면에 보여 주기만 한다.
 * 배지 이름·단계는 화면(src/badges.ts)에 있다. 숫자는 이미 있는 표에서 센다 (새 표 없음).
 */
final class Badges
{
    private const HIDE = 'hide-marks', ASK = 60;

    public function __construct(private readonly Db $db, private readonly ?Config $cfg = null, private readonly string $adminsFile = '') {}

    /** 이름 옆 표시: 계급 번호, 관리자, 가게 주인·직원. 포인트 숫자는 주지 않고, 숨긴 회원과 모르는 아이디는 빼고 돌려준다 */
    public function marks(string $u, array $b): array
    {
        $ids = $b['ids'] ?? null;
        if (!is_array($ids) || !array_is_list($ids) || count($ids) > self::ASK || array_filter($ids, fn ($x) => !is_string($x) || preg_match('/^@[\x21-\x7e]{1,254}$/D', $x) !== 1)) throw ApiError::badRequest('BAD_IDS', '회원 목록이 올바르지 않아요');
        $hidden = $this->db->one('SELECT 1 FROM kg_profile_items WHERE user_id = ? AND item_id = ?', [$u, self::HIDE]) !== null;
        if (!$ids) return ['rows' => (object) [], 'hidden' => $hidden];
        $in = implode(',', array_fill(0, count($ids), '?')); $rows = [];
        $who = $this->db->all("SELECT m.matrix_user_id mx, m.user_id u, (SELECT 1 FROM kg_profile_items p WHERE p.user_id = m.user_id AND p.item_id = ?) hide,
                (SELECT 1 FROM kg_mall_shops s WHERE s.owner_id = m.user_id AND s.status = 'APPROVED') own,
                (SELECT COALESCE(SUM(l.amount),0) FROM kg_reward_ledger l WHERE l.user_id = m.user_id AND " . Ranks::counted('l') . ") earned,
                (SELECT MAX(CAST(SUBSTRING(l.source_key, 7) AS UNSIGNED)) FROM kg_reward_ledger l WHERE l.user_id = m.user_id AND l.source_key LIKE 'promo:%') kept
            FROM kg_matrix_accounts m WHERE m.matrix_user_id IN ($in)", [self::HIDE, ...$ids]);
        $x = $this->adminsFile !== '' && is_file($this->adminsFile) ? json_decode((string) file_get_contents($this->adminsFile), true) : null;
        $staff = [];
        if ((int) ($this->cfg?->get('features.mallstaff') ?? 0) === 1) foreach ($this->db->all("SELECT JSON_EXTRACT(data, '$.staff') s FROM kg_mall_shops WHERE status = 'APPROVED' AND JSON_LENGTH(data, '$.staff') > 0") as $s) foreach (json_decode((string) $s['s'], true) ?: [] as $id) $staff[$id] = 1;
        $ranks = new Ranks($this->db, $this->cfg);
        foreach ($who as $r) {
            if ($r['hide'] && $r['u'] !== $u) continue;
            $id = $r['mx']; $admin = is_array($x) && (($x['owner'] ?? null) === $id || isset($x['admins'][$id]));
            $rows[$id] = ['rank' => $ranks->of((int) $r['earned'], (int) $r['kept'])] + ($admin ? ['admin' => true] : []) + ($r['own'] ? ['shop' => 'owner'] : (isset($staff[$id]) ? ['shop' => 'staff'] : []));
        }
        return ['rows' => (object) $rows, 'hidden' => $hidden];
    }

    /** 내 계급과 직책을 다른 회원에게 보일지. 고른 것은 서버에 두어 다른 회원의 화면에도 가지 않는다 */
    public function show(string $u, array $b): array
    {
        if (!is_bool($b['on'] ?? null)) throw ApiError::badRequest('BAD_REQUEST', '요청이 올바르지 않아요');
        if ($b['on']) $this->db->run('DELETE FROM kg_profile_items WHERE user_id = ? AND item_id = ?', [$u, self::HIDE]);
        else $this->db->run('INSERT IGNORE INTO kg_profile_items (user_id, item_id, points) VALUES (?, ?, 0)', [$u, self::HIDE]);
        return ['hidden' => !$b['on']];
    }

    public function stats(string $u): array
    {
        $n = fn (string $sql) => (int) ($this->db->one($sql, [$u])['n'] ?? 0);
        $q = $this->db->one('SELECT COALESCE(SUM(answered),0) a, COALESCE(SUM(correct),0) c, COUNT(*) k FROM kg_quiz_stats WHERE user_id = ? AND answered > 0', [$u]);
        return ['stats' => [
            'attendance' => $n("SELECT COUNT(*) n FROM kg_mission_claims WHERE user_id = ? AND mission_id = 'attendance'"),
            'quizAnswered' => (int) $q['a'],
            'quizCorrect' => (int) $q['c'],
            'quizCategories' => (int) $q['k'],
            'quizPerfect' => $n('SELECT COUNT(*) n FROM kg_quiz_runs WHERE user_id = ? AND finished_at IS NOT NULL AND correct = answered AND answered >= 5'),
            'auctionWins' => $n("SELECT COUNT(*) n FROM kg_rounds WHERE user_id = ? AND status = 'WON'"),
            'liveEntries' => $n('SELECT COUNT(*) n FROM kg_live_entries WHERE user_id = ?'),
            'liveWins' => $n("SELECT COUNT(*) n FROM kg_live_rounds WHERE winner_user_id = ? AND winner_kind = 'USER'"),
            'videos' => $n("SELECT COUNT(*) n FROM kg_reward_ledger WHERE user_id = ? AND source_key LIKE 'video:done:%'"),
            // 쇼핑: 끝난 주문만(선물 받은 것, 내 가게 주문은 빼고). shops는 서로 다른 쇼핑몰 가게 수
            'orders' => $n("SELECT COUNT(*) n FROM kg_mall_orders o JOIN kg_mall_shops s ON s.id = o.shop_id AND s.owner_id <> o.user_id WHERE o.user_id = ? AND o.gift_id IS NULL AND o.status IN ('picked','delivered')")
                + $n("SELECT COUNT(*) n FROM kg_store_orders WHERE user_id = ? AND status = 'picked'")
                + $n("SELECT COUNT(*) n FROM kg_shop_orders o JOIN kg_talk_shops s ON s.id = o.shop_id AND s.owner_id <> o.buyer_id WHERE o.buyer_id = ? AND o.state = 'done'"),
            'shops' => $n("SELECT COUNT(DISTINCT o.shop_id) n FROM kg_mall_orders o JOIN kg_mall_shops s ON s.id = o.shop_id AND s.owner_id <> o.user_id WHERE o.user_id = ? AND o.gift_id IS NULL AND o.status IN ('picked','delivered')"),
            'stampCards' => $n("SELECT COUNT(*) n FROM kg_reward_ledger WHERE user_id = ? AND (source_key LIKE 'stamp:%' OR source_key LIKE 'shopstamp:%')"),
            // 가장 길게 이어진 출석: 날짜에서 순번을 빼면 이어진 날끼리 같은 값이 된다
            'streak' => $n("SELECT COALESCE(MAX(c), 0) n FROM (SELECT COUNT(*) c FROM (SELECT DATE_SUB(period_key, INTERVAL ROW_NUMBER() OVER (ORDER BY period_key) DAY) g FROM kg_mission_claims WHERE user_id = ? AND mission_id = 'attendance') a GROUP BY g) b"),
            'miniGames' => $n("SELECT COUNT(*) n FROM kg_minigame_sessions WHERE user_id = ? AND status = 'DONE'"),
        ] + ($this->cfg !== null && (int) $this->cfg->get('features.boardrank') === 1 ? (new BoardRank($this->db, $this->cfg))->counts($u) : [])];
    }
}
