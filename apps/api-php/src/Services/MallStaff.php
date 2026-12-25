<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\{Config, Db};
use Kkb\Http\ApiError;

/**
 * 가게 직원(스위치 mallstaff). 주인이 가게 정보의 staff에 톡 아이디를 10명까지 올린다.
 * 직원은 주문 접수·준비 끝·건넴·안 옴·발송만 한다(가게 정보·상품·할인권·반품 승인·환불은 주인만). 직원이 한 일은 기록에 남는다.
 */
final class MallStaff
{
    public const ACTIONS = ['accept', 'ready', 'picked', 'noshow', 'ship'];

    public function __construct(private readonly Db $db, private readonly Config $cfg) {}

    /** 이 사람이 이 가게 직원인지 */
    public function is(string $uid, string $shop): bool
    {
        if (!$this->cfg->get('features.mallstaff')) return false;
        $mx = $this->db->one('SELECT matrix_user_id m FROM kg_matrix_accounts WHERE user_id = ?', [$uid])['m'] ?? null;
        $s = $mx ? $this->db->one("SELECT data FROM kg_mall_shops WHERE id = ? AND status = 'APPROVED'", [$shop]) : null;
        return $s !== null && in_array($mx, json_decode($s['data'], true, 16, JSON_THROW_ON_ERROR)['staff'] ?? [], true);
    }
    public function log(string $uid, string $shop, string $order, string $action): void
    {
        $this->db->run('INSERT INTO kg_mall_staff_log (shop_id, user_id, order_id, action, created_at) VALUES (?, ?, ?, ?, NOW(3))', [$shop, $uid, $order, $action]);
    }
    /** 직원: 내가 일하는 가게들의 진행 중 주문(손님 톡 아이디는 주지 않는다) */
    public function orders(string $uid): array
    {
        $this->on();
        $mx = $this->db->one('SELECT matrix_user_id m FROM kg_matrix_accounts WHERE user_id = ?', [$uid])['m'] ?? throw new ApiError(401, 'MATRIX_LINK_REQUIRED', '톡 계정으로 로그인해 주세요');
        $shops = array_values(array_filter($this->db->all("SELECT id, data FROM kg_mall_shops WHERE status = 'APPROVED' AND data LIKE ?", ['%' . addcslashes(json_encode($mx, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), '%_\\') . '%']),
            fn ($s) => in_array($mx, json_decode($s['data'], true)['staff'] ?? [], true)));
        $out = [];
        foreach ($shops as $s) {
            $rows = $this->db->all("SELECT id, status, lines_json, total, memo, pickup_code, pickup_at, pricing_json, shipping_json FROM kg_mall_orders WHERE shop_id = ? AND status IN ('placed','accepted','ready','paid') ORDER BY created_at LIMIT 100", [$s['id']]);
            $out[] = ['shopId' => $s['id'], 'name' => json_decode($s['data'], true)['name'] ?? '', 'orders' => array_map(fn ($o) => ['id' => $o['id'], 'status' => $o['status'], 'lines' => json_decode($o['lines_json'], true), 'total' => (int) $o['total'], 'pickupCode' => $o['pickup_code'],
                'pickupAt' => $o['pickup_at'] === null ? null : Db::iso(Db::dtToMs($o['pickup_at'])), 'table' => isset($o['pricing_json']) ? (json_decode((string) $o['pricing_json'], true)['table'] ?? null) : null, 'shipping' => isset($o['shipping_json']), 'memo' => (string) $o['memo']], $rows)];
        }
        return ['shops' => $out];
    }
    /** 주인: 직원이 한 일 최근 100건 */
    public function history(string $uid): array
    {
        $this->on();
        $shop = $this->db->one('SELECT id FROM kg_mall_shops WHERE owner_id = ?', [$uid])['id'] ?? throw ApiError::notFound('가게가 없어요');
        return ['rows' => array_map(fn ($r) => ['who' => $r['who'], 'order' => $r['order_id'], 'action' => $r['action'], 'at' => (int) $r['at']],
            $this->db->all('SELECT m.matrix_user_id who, l.order_id, l.action, UNIX_TIMESTAMP(l.created_at) * 1000 at FROM kg_mall_staff_log l LEFT JOIN kg_matrix_accounts m ON m.user_id = l.user_id WHERE l.shop_id = ? ORDER BY l.id DESC LIMIT 100', [$shop]))];
    }
    private function on(): void { if (!$this->cfg->get('features.mallstaff')) throw new ApiError(403, 'FEATURE_OFF', '아직 준비 중이에요'); }
}
