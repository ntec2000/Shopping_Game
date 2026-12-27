<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Config;
use Kkb\Db;
use Kkb\Http\ApiError;

/** 결제·적립 없는 픽업 예약. 쓰기는 호출자의 멱등 트랜잭션 안에서 처리한다. */
final class Orders
{
    public const STATUSES = ['placed', 'accepted', 'ready', 'picked', 'canceled', 'noshow'];
    private const NEXT = ['placed' => ['accept' => 'accepted', 'cancel' => 'canceled'],
        'accepted' => ['ready' => 'ready', 'cancel' => 'canceled'], 'ready' => ['picked' => 'picked', 'noshow' => 'noshow']];

    public function __construct(private readonly Db $db, private readonly Config $cfg) {}

    public static function pickupTime(mixed $value, int $now): int
    {
        $ms = $value;
        if (is_string($value) && preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/D', $value)) {
            try {
                $date = new \DateTimeImmutable($value);
                $errors = \DateTimeImmutable::getLastErrors();
                $ms = $errors && ($errors['warning_count'] || $errors['error_count']) ? null : (int) $date->format('Uv');
            } catch (\Exception) { $ms = null; }
        }
        if (!is_int($ms) || $ms < $now + 1_800_000 || $ms > $now + 604_800_000) {
            throw ApiError::badRequest('BAD_PICKUP_TIME', '픽업은 지금부터 30분 뒤~7일 안으로 정해 주세요');
        }
        return $ms;
    }

    public function create(string $uid, array $body): array
    {
        if ((int) $this->cfg->get('features.mall') !== 1) throw new ApiError(403, 'FEATURE_OFF', '지금은 쉬고 있는 기능이에요');
        ContextCards::only($body, ['storeId', 'lines', 'expectTotal', 'pickupAt', 'method']);
        if (($body['method'] ?? null) !== 'store') throw ApiError::badRequest('BAD_METHOD', '매장에서만 결제할 수 있어요');
        $sid = $body['storeId'] ?? null; $input = $body['lines'] ?? null; $expected = $body['expectTotal'] ?? null;
        if (!is_string($sid) || !preg_match('/^[A-Za-z0-9_-]{1,16}$/D', $sid)
            || !is_array($input) || !array_is_list($input) || count($input) < 1 || count($input) > 20
            || !is_int($expected) || $expected < 0) throw ApiError::badRequest('BAD_ORDER', '매장·상품·금액을 확인해 주세요');
        foreach ($input as $line) {
            if (!is_array($line)) throw ApiError::badRequest('BAD_LINES', '상품과 수량을 확인해 주세요');
            ContextCards::only($line, ['itemId', 'qty']);
            if (!is_string($line['itemId'] ?? null) || !preg_match('/^[A-Za-z0-9_-]{1,24}$/D', $line['itemId'])
                || !is_int($line['qty'] ?? null) || $line['qty'] < 1 || $line['qty'] > 10) throw ApiError::badRequest('BAD_LINES', '상품별 수량은 1~10개예요');
        }
        // App의 회원 지갑 잠금으로 동시 주문·합치기·탈퇴와 진행 중 5건 제한을 직렬화한다.
        $count = (int) $this->db->one("SELECT COUNT(*) n FROM kg_store_orders WHERE user_id = ? AND status IN ('placed','accepted','ready')", [$uid])['n'];
        if ($count >= 5) throw ApiError::conflict('ORDER_LIMIT', '진행 중인 주문은 5건까지예요');
        $store = $this->db->one('SELECT id, name, status FROM kg_stores WHERE id = ? FOR UPDATE', [$sid]);
        if (!$store || $store['status'] !== 'APPROVED') throw ApiError::notFound('주문할 수 없는 매장이에요');
        $sid = $store['id']; $lines = []; $total = 0;
        foreach ($input as $line) {
            $item = $this->db->one('SELECT id, name, price FROM kg_store_items WHERE id = ? AND store_id = ? FOR UPDATE', [$line['itemId'], $sid]);
            if (!$item) throw ApiError::notFound('이 매장의 상품이 아니에요');
            $id = $item['id'];
            $qty = ($lines[$id]['qty'] ?? 0) + $line['qty'];
            if ($qty > 10) throw ApiError::badRequest('BAD_LINES', '같은 상품은 합쳐서 10개까지예요');
            $unit = (int) $item['price'];
            $lines[$id] = ['itemId' => $id, 'name' => $item['name'], 'unit' => $unit, 'qty' => $qty, 'sum' => $unit * $qty];
            $total += $unit * $line['qty'];
        }
        if ($total !== $expected) throw ApiError::conflict('PRICE_CHANGED', '상품 금액이 달라졌어요. 다시 확인해 주세요');
        $now = $this->db->nowMs(); $pickup = self::pickupTime($body['pickupAt'] ?? null, $now);
        // 매장 행 잠금 아래 배정한다. 진행 중인 주문끼리만 번호가 달라야 한다.
        $used = array_fill_keys(array_column($this->db->all('SELECT active_code FROM kg_store_orders WHERE store_id = ? AND active_code IS NOT NULL', [$sid]), 'active_code'), true);
        $start = random_int(0, 9999); $code = null;
        for ($i = 0; $i < 10000; $i++) {
            $candidate = sprintf('%04d', ($start + $i) % 10000);
            if (!isset($used[$candidate])) { $code = $candidate; break; }
        }
        if ($code === null) throw ApiError::conflict('STORE_BUSY', '매장 주문이 가득 찼어요');
        $id = bin2hex(random_bytes(16));
        $this->db->run('INSERT INTO kg_store_orders (id, user_id, store_id, store_name, lines_json, total, pickup_at, pickup_code, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [$id, $uid, $sid, $store['name'], json_encode(array_values($lines), JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), $total, Db::msToDt($pickup), $code, Db::msToDt($now)]);
        return self::view($this->db->one('SELECT * FROM kg_store_orders WHERE id = ?', [$id]));
    }

    /** scope는 라우터가 정한 user/store/admin만 받는다. */
    public function listing(string $scope, string $subject = '', mixed $status = ''): array
    {
        [$where, $args] = self::scope($scope, $subject);
        if ($scope === 'admin' && $status !== '') {
            if (!in_array($status, self::STATUSES, true)) throw ApiError::badRequest('BAD_STATUS', '주문 상태를 확인해 주세요');
            $where .= ' AND status = ?'; $args[] = $status;
        }
        return ['rows' => array_map(fn ($row) => self::view($row, $scope === 'admin'),
            $this->db->all("SELECT * FROM kg_store_orders WHERE $where ORDER BY created_at DESC, id DESC LIMIT 50", $args))];
    }

    public function transition(string $scope, string $subject, string $id, string $action, array $body): array
    {
        ContextCards::only($body, []);
        [$where, $args] = self::scope($scope, $subject);
        $row = $this->db->one("SELECT * FROM kg_store_orders WHERE id = ? AND $where FOR UPDATE", [$id, ...$args]);
        if (!$row) throw ApiError::notFound('없는 주문이에요');
        $next = self::NEXT[$row['status']][$action] ?? null;
        if ($next === null || ($scope === 'user' && $action !== 'cancel')) throw ApiError::conflict('BAD_STATUS', '이 상태에서는 처리할 수 없어요');
        $this->db->run('UPDATE kg_store_orders SET status = ? WHERE id = ?', [$next, $id]);
        $row['status'] = $next;
        return self::view($row);
    }

    private static function scope(string $scope, string $subject): array
    {
        return match ($scope) { 'user' => ['user_id = ?', [$subject]], 'store' => ['store_id = ?', [$subject]], 'admin' => ['1=1', []] };
    }

    private static function view(array $row, bool $admin = false): array
    {
        $lines = json_decode($row['lines_json'], true, 512, JSON_THROW_ON_ERROR);
        $view = ['id' => $row['id'], 'storeId' => $row['store_id'], 'storeName' => $row['store_name'],
            'summary' => $lines[0]['name'] . (count($lines) > 1 ? ' 외 ' . (count($lines) - 1) . '개' : ''),
            'total' => (int) $row['total'], 'pickupAt' => Db::iso(Db::dtToMs($row['pickup_at'])), 'status' => $row['status']];
        return $admin ? $view : $view + ['lines' => $lines, 'pickupCode' => $row['pickup_code'], 'createdAt' => Db::iso(Db::dtToMs($row['created_at']))];
    }
}
