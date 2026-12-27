<?php
declare(strict_types=1);
namespace Kkb\Services;

use Kkb\Db;
use Kkb\Http\ApiError;

final class AdminOrderList
{
    public static function page(Db $db, array $query): array
    {
        ContextCards::only($query, ['source','channel','state','limit','offset']);
        $limit = filter_var($query['limit'] ?? 50, FILTER_VALIDATE_INT);
        $offset = filter_var($query['offset'] ?? 0, FILTER_VALIDATE_INT);
        if (!$limit || $limit < 1 || $limit > 100 || $offset === false || $offset < 0 || $offset > PHP_INT_MAX - 101) {
            throw ApiError::badRequest('BAD_PAGE', '조회 범위를 확인해 주세요');
        }
        $where = $args = [];
        foreach (['source','channel','state'] as $key) {
            if (!isset($query[$key])) continue;
            $value = $query[$key];
            if (!is_string($value) || !preg_match('/^[a-z]{1,24}$/D', $value)
                || ($key === 'source' && !in_array($value, ['talk','store','mall'], true))) {
                throw ApiError::badRequest('BAD_FILTER', '주문 검색 조건을 확인해 주세요');
            }
            $where[] = "$key = ?";
            $args[] = $value;
        }
        $sql = <<<SQL
            SELECT * FROM (
                SELECT 'mall' source, id, shop_name shop, IF(shipping_json IS NULL,'pickup','parcel') channel,
                    status state, total, ROUND(UNIX_TIMESTAMP(created_at)*1000) created FROM kg_mall_orders
                UNION ALL
                SELECT 'store', id, store_name, 'pickup', status, total,
                    ROUND(UNIX_TIMESTAMP(created_at)*1000) FROM kg_store_orders
                UNION ALL
                SELECT 'talk', CAST(o.id AS CHAR CHARACTER SET ascii) COLLATE ascii_bin, s.name, o.channel,
                    o.state, o.total, o.created_ms FROM kg_shop_orders o LEFT JOIN kg_talk_shops s ON s.id=o.shop_id
            ) orders_all
            SQL;
        if ($where) $sql .= ' WHERE ' . implode(' AND ', $where);
        $sql .= ' ORDER BY created DESC, source, id DESC LIMIT ' . ($limit + 1) . " OFFSET $offset";
        $rows = $db->all($sql, $args);
        $next = count($rows) > $limit ? $offset + $limit : null;
        if ($next !== null) array_pop($rows);
        foreach ($rows as &$row) {
            $row['created'] = (int) $row['created'];
            $row['total'] = (int) $row['total'];
        }
        return ['rows'=>$rows, 'next'=>$next];
    }
}
