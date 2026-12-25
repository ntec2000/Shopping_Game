<?php
declare(strict_types=1);
namespace Kkb\Pay;
use Kkb\{Config, Db};
use Kkb\Http\ApiError;
use Kkb\Services\{ContextCards, Mall};

/**
 * 월정액 회원 관리: 상태, 해지, 받은 혜택, 관리자 현황과 할인율.
 * 회원 자격은 결제 장부(kg_charged)로만 생긴다. 여기에는 회원으로 만들어 주는 길이 없다.
 * 저절로 다시 결제하지 않는다. 기간이 끝나기 전에 회원이 직접 한 달을 더 산다.
 */
final class MemberCare
{
    private const DAY = 86_400_000;
    public function __construct(private readonly Db $db, private readonly Config $cfg, private readonly Mall $mall) {}

    private function on(): void { if (!$this->cfg->get('features.membership')) throw new ApiError(403, 'FEATURE_OFF', '준비 중입니다.'); }

    /** none 가입한 적 없음, active 쓰는 중, ending 해지함(기간 끝까지 씀), ended 끝남 */
    public static function status(?array $m, int $now): string
    {
        if (!$m || !(int) $m['until_ms']) return 'none';
        return (int) $m['until_ms'] <= $now ? 'ended' : ($m['quit_ms'] !== null ? 'ending' : 'active');
    }

    public function perks(string $uid): array
    {
        $this->on(); $now = $this->db->nowMs();
        $m = $this->db->one('SELECT until_ms, quit_ms FROM kg_members WHERE uid = ?', [$uid]);
        $sum = $this->db->one('SELECT COUNT(*) n, COALESCE(SUM(saved), 0) s FROM kg_member_perks WHERE uid = ?', [$uid]);
        return ['status' => self::status($m, $now), 'until' => $m && (int) $m['until_ms'] ? (int) $m['until_ms'] : null, 'quitAt' => $m['quit_ms'] ?? null,
            'periods' => array_map(fn ($r) => ['from' => (int) $r['starts'], 'to' => (int) $r['ends'], 'paid' => (int) $r['remaining']], $this->db->all('SELECT starts, ends, remaining FROM kg_charged WHERE uid = ? AND remaining > 0 ORDER BY starts DESC LIMIT 24', [$uid])),
            'count' => (int) $sum['n'], 'saved' => (int) $sum['s'],
            'perks' => array_map(fn ($r) => ['kind' => $r['kind'], 'title' => $r['title'], 'saved' => (int) $r['saved'], 'at' => (int) $r['at_ms']], $this->db->all('SELECT kind, title, saved, at_ms FROM kg_member_perks WHERE uid = ? ORDER BY at_ms DESC LIMIT 50', [$uid]))];
    }

    public function quit(string $uid, bool $quit): array
    {
        $this->on(); $now = $this->db->nowMs();
        if (!$this->db->one('SELECT 1 FROM kg_members WHERE uid = ? AND until_ms > ?', [$uid, $now])) throw ApiError::conflict('NOT_MEMBER', '지금 쓰는 월정액이 없어요');
        $this->db->run('UPDATE kg_members SET quit_ms = ? WHERE uid = ?', [$quit ? $now : null, $uid]);
        return $this->perks($uid);
    }

    public static function record(Db $db, string $uid, string $kind, string $ref, string $title, int $saved): void
    {
        if ($saved > 0) $db->run('INSERT IGNORE INTO kg_member_perks (uid, kind, ref, title, saved, at_ms) VALUES (?, ?, ?, ?, ?, ?)', [$uid, $kind, $ref, mb_substr($title, 0, 80), $saved, $db->nowMs()]);
    }

    /** 회원 할인권을 쓴 주문이 취소됐을 때: 내역을 지우고, 그 이용권으로 받은 다른 혜택이 없으면 쓴 표시도 푼다 */
    public static function undo(Db $db, string $order): void
    {
        $p = $db->one("SELECT uid, at_ms FROM kg_member_perks WHERE kind = 'coupon' AND ref = ?", [$order]);
        if (!$p) return;
        $lot = $db->one('SELECT order_id, starts, ends FROM kg_charged WHERE uid = ? AND starts <= ? AND ends > ? AND remaining > 0 FOR UPDATE', [$p['uid'], $p['at_ms'], $p['at_ms']]);
        $db->run("DELETE FROM kg_member_perks WHERE kind = 'coupon' AND ref = ?", [$order]);
        if ($lot && !$db->one('SELECT 1 FROM kg_member_perks WHERE uid = ? AND at_ms >= ? AND at_ms < ?', [$p['uid'], $lot['starts'], $lot['ends']])) $db->run('UPDATE kg_charged SET used_discount = 0 WHERE order_id = ?', [$lot['order_id']]);
    }

    /* ── 관리자 ── */

    public function admin(string $uid): array
    {
        $this->mall->admin($uid); $now = $this->db->nowMs(); $n = fn (string $sql, array $a) => (int) $this->db->one("SELECT COUNT(*) n $sql", $a)['n'];
        $daily = []; $lots = $this->db->all('SELECT uid, starts, ends FROM kg_charged WHERE remaining > 0 AND ends > ? AND starts <= ?', [$now - 90 * self::DAY, $now]);
        for ($i = 89; $i >= 0; $i--) { $t = $now - $i * self::DAY; $daily[] = ['day' => Db::kstDay($t), 'n' => count(array_unique(array_column(array_filter($lots, fn ($l) => $l['starts'] <= $t && $l['ends'] > $t), 'uid')))]; }
        // 지난 30일에 기간이 끝난 사람 가운데 이어서 산 사람
        $ended = $n('FROM kg_charged WHERE remaining > 0 AND ends > ? AND ends <= ?', [$now - 30 * self::DAY, $now]);
        $kept = $n('FROM kg_charged a WHERE a.remaining > 0 AND a.ends > ? AND a.ends <= ? AND EXISTS (SELECT 1 FROM kg_charged b WHERE b.uid = a.uid AND b.remaining > 0 AND b.starts >= a.ends AND b.starts <= a.ends + ?)', [$now - 30 * self::DAY, $now, 3 * self::DAY]);
        $perk = $this->db->one('SELECT COUNT(*) n, COALESCE(SUM(saved), 0) s FROM kg_member_perks WHERE at_ms > ?', [$now - 30 * self::DAY]);
        return ['on' => (bool) $this->cfg->get('features.membership'), 'payOn' => (bool) $this->cfg->get('features.pay'), 'winPermille' => (int) $this->cfg->get('member.winPermille'), 'normalPermille' => 100,
            'active' => $n('FROM kg_members WHERE until_ms > ?', [$now]), 'ending' => $n('FROM kg_members WHERE until_ms > ? AND quit_ms IS NOT NULL', [$now]),
            'soon' => $n('FROM kg_members WHERE until_ms > ? AND until_ms <= ?', [$now, $now + 7 * self::DAY]), 'ended30' => $ended, 'kept30' => $kept, 'perks30' => (int) $perk['n'], 'saved30' => (int) $perk['s'], 'daily' => $daily,
            'members' => array_map(fn ($r) => ['id' => $r['uid'], 'name' => $r['nickname'] ?: '이름 없음', 'status' => self::status($r, $now), 'until' => (int) $r['until_ms'], 'months' => (int) $r['months']],
                $this->db->all('SELECT m.*, w.nickname, (SELECT COUNT(*) FROM kg_charged c WHERE c.uid = m.uid AND c.remaining > 0) months FROM kg_members m LEFT JOIN kg_reward_wallets w ON w.user_id = CONVERT(m.uid USING ascii) COLLATE ascii_bin WHERE m.until_ms > 0 ORDER BY m.until_ms DESC LIMIT 200'))];
    }

    /** 낙찰 할인율은 총괄 관리자만. 회원이 아닌 사람(100)보다 비싸질 수 없다 */
    public function save(string $uid, array $b): array
    {
        $me = $this->mall->admin($uid, true); ContextCards::only($b, ['winPermille']); $v = $b['winPermille'] ?? null;
        if (!is_int($v) || $v < 10 || $v > 100) throw ApiError::badRequest('BAD_RATE', '회원이 내는 비율은 1%~10% 사이예요');
        $this->db->tx(function () use ($v, $me) {
            $row = $this->db->one("SELECT config_value FROM kg_app_config WHERE config_key = 'policy' FOR UPDATE");
            $cur = $row ? (json_decode((string) $row['config_value'], true) ?: []) : []; $cur['member']['winPermille'] = $v;
            $this->db->run("REPLACE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('policy', ?, ?)", [json_encode($cur), 'member-' . gmdate('Ymd-His')]);
            $this->db->run("INSERT INTO kg_admin_audit (ip_hash, action, ok, detail) VALUES ('members', 'membership.rate', 1, ?)", [json_encode(['by' => $me, 'from' => $this->cfg->get('member.winPermille'), 'to' => $v], JSON_UNESCAPED_UNICODE)]);
        });
        return ['ok' => true];
    }
}
