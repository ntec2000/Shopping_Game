<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Http\ApiError;

trait ShopOrderReports
{
    private static function queryValue(array $q, string $key): string
    {
        $value = $q[$key] ?? '';
        if (!is_string($value) || strlen($value) > 255) {
            throw ApiError::badRequest('BAD_QUERY', '조회 조건을 확인해 주세요');
        }
        return $value;
    }

    /** A null uid is reserved for the authenticated admin routes. */
    public function listing(?string $uid, array $q): array
    {
        $where = [];
        $args = [];
        if ($uid !== null) {
            $where[] = match (self::queryValue($q, 'as')) {
                '', 'buyer' => 'o.buyer_id = ?',
                'seller' => 's.owner_id = ?',
                default => throw ApiError::badRequest('BAD_QUERY', '주문 조회 대상을 확인해 주세요'),
            };
            $args[] = $uid;
        }
        foreach (['shop' => 'o.shop_id', 'channel' => 'o.channel', 'state' => 'o.state'] as $key => $column) {
            $value = self::queryValue($q, $key);
            if ($value === '') continue;
            $where[] = "$column = ?";
            $args[] = $value;
        }
        $before = self::queryValue($q, 'before');
        if ($before !== '') {
            if (!preg_match('/^[1-9][0-9]{0,19}$/D', $before)) {
                throw ApiError::badRequest('BAD_QUERY', '주문 번호를 확인해 주세요');
            }
            $where[] = 'o.id < CAST(? AS UNSIGNED)';
            $args[] = $before;
        }
        $sql = self::FIELDS . self::SOURCE . ($where ? ' WHERE ' . implode(' AND ', $where) : '');
        $rows = $this->db->all($sql . ' ORDER BY o.id DESC LIMIT 51', $args);
        $next = count($rows) > 50 ? (string)$rows[49]['id'] : null;
        $orders = array_map(fn(array $row) => $this->present($row, $uid), array_slice($rows, 0, 50));
        return ['orders' => $orders, 'before' => $next];
    }

    public function summary(?string $uid, array $q): array
    {
        $month = self::queryValue($q, 'month');
        if (!preg_match('/^[0-9]{4}(0[1-9]|1[0-2])$/D', $month)) {
            throw ApiError::badRequest('BAD_QUERY', '조회 월을 확인해 주세요');
        }
        $start = \DateTimeImmutable::createFromFormat('!Ym', $month, new \DateTimeZone('Asia/Seoul'));
        $args = [$start->getTimestamp() * 1000, $start->modify('+1 month')->getTimestamp() * 1000];
        $sql = "SELECT s.id, s.name, m.matrix_user_id, o.channel,
                       SUM(o.state = 'done') AS n,
                       SUM(IF(o.state = 'done', o.total, 0)) AS won,
                       SUM(IF(o.state = 'refunded', o.refunded, 0)) AS back_won,
                       SUM(o.state IN " . self::WAITING . ") AS waiting
                FROM kg_shop_orders o JOIN kg_talk_shops s ON s.id = o.shop_id
                LEFT JOIN kg_matrix_accounts m ON m.user_id = s.owner_id
                WHERE o.created_ms >= ? AND o.created_ms < ?";
        if ($uid !== null) {
            $sql .= ' AND s.owner_id = ?';
            $args[] = $uid;
        }
        $shop = self::queryValue($q, 'shop');
        if ($shop !== '') {
            $sql .= ' AND s.id = ?';
            $args[] = $shop;
        }
        $rows = [];
        foreach ($this->db->all($sql . ' GROUP BY s.id, s.name, m.matrix_user_id, o.channel ORDER BY s.id, o.channel', $args) as $r) {
            $id = $r['id'];
            $rows[$id] ??= ['shop' => $id, 'shopName' => $r['name'], 'owner' => (string)$r['matrix_user_id'],
                'channels' => [], 'waiting' => 0];
            $rows[$id]['waiting'] += (int)$r['waiting'];
            $rows[$id]['channels'][$r['channel']] = ['n' => (int)$r['n'], 'won' => (int)$r['won'], 'back' => (int)$r['back_won']];
        }
        return ['rows' => array_values($rows)];
    }
}
