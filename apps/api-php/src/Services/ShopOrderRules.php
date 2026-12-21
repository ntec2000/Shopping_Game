<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Http\ApiError;

final class ShopOrderRules
{
    public const CHANNELS = ['delivery', 'parcel', 'pickup', 'visit', 'gift', 'trip', 'quote'];
    private const CARRIERS = ['cj', 'hanjin', 'lotte', 'epost', 'logen'];
    private const RETURN_MS = 7 * 86400000;

    // action => [actor, possible source states, target, optional channels]
    private const RULES = [
        'accept' => ['seller', ['placed'], 'accepted'],
        'reject' => ['seller', ['placed'], 'rejected'],
        'cancel' => ['buyer', ['placed', 'accepted'], 'canceled'],
        'cook' => ['seller', ['accepted'], 'cooking', ['delivery', 'pickup']],
        'ship' => ['seller', ['accepted', 'cooking'], 'shipped', ['delivery', 'parcel', 'gift']],
        'done' => ['seller', ['accepted', 'cooking', 'shipped'], 'done'],
        'return' => ['buyer', ['done'], 'returning'],
        'approve' => ['seller', ['returning'], 'refunded'],
        'deny' => ['seller', ['returning'], 'done'],
    ];

    private static function check(bool $valid): void
    {
        if (!$valid) throw new ApiError(400, 'BAD_ORDER', '주문 정보를 확인해 주세요.');
    }

    private static function fields(array $data, array $allowed): void
    {
        self::check(!array_diff(array_keys($data), $allowed));
    }

    private static function text(mixed $value, int $max): string
    {
        self::check(is_string($value) && preg_match('/^[^\p{Cc}]+$/uD', $value) === 1);
        $value = trim($value);
        self::check(preg_match('/\S/u', $value) === 1 && mb_strlen($value, 'UTF-8') <= $max);
        return $value;
    }

    private static function number(mixed $value, int $min, int $max): int
    {
        self::check(is_int($value) && $value >= $min && $value <= $max);
        return $value;
    }

    public static function create(array $body): array
    {
        self::fields($body, ['shop', 'channel', 'lines', 'tip', 'at', 'until', 'gift', 'total']);
        $shop = self::text($body['shop'] ?? null, 255);
        $channel = $body['channel'] ?? null;
        self::check(in_array($channel, self::CHANNELS, true));
        $gift = null;
        if ($channel === 'gift') {
            $gift = self::text($body['gift'] ?? null, 255);
            self::check(preg_match('/^@[^:\s]+:\S+$/uD', $gift) === 1);
        } else {
            self::check(!isset($body['gift']));
        }
        $at = isset($body['at']) ? self::number($body['at'], 1, 253402300799999) : null;
        $until = isset($body['until']) ? self::number($body['until'], 1, 253402300799999) : null;
        self::check($until === null || ($at !== null && $until > $at));

        $tip = self::number($body['tip'] ?? null, 0, 1000000);
        $total = $tip;
        $items = $body['lines'] ?? null;
        self::check(is_array($items) && array_is_list($items) && count($items) >= 1 && count($items) <= 30);
        $lines = [];
        foreach ($items as $line) {
            self::check(is_array($line));
            self::fields($line, ['goods', 'name', 'price', 'qty']);
            $goods = self::text($line['goods'] ?? null, 255);
            $name = self::text($line['name'] ?? null, 40);
            $price = self::number($line['price'] ?? null, 0, 1000000000);
            $qty = self::number($line['qty'] ?? null, 1, 20);
            $total += $price * $qty;
            self::check($total <= 1000000000);
            $lines[] = compact('goods', 'name', 'price', 'qty');
        }
        if (self::number($body['total'] ?? null, 0, 1000000000) !== $total) {
            throw ApiError::conflict('PRICE_CHANGED', '주문 합계가 달라졌어요.');
        }
        return compact('shop', 'channel', 'lines', 'tip', 'at', 'until', 'gift', 'total');
    }

    /** Caller resolves the actor and supplies a locked order and server time. */
    public static function transition(array $order, string $action, string $role, array $body, int $nowMs): array
    {
        $rule = $action === 'cancel' && $role === 'seller'
            ? ['seller',['accepted','cooking'],'canceled']
            : (self::RULES[$action] ?? null);
        $state = $order['state'];
        $channel = $order['channel'];
        if (!$rule || $role !== $rule[0] || !in_array($state, $rule[1], true)
            || !in_array($channel, $rule[3] ?? self::CHANNELS, true)) {
            throw ApiError::conflict('BAD_STATE', '지금은 이 주문을 변경할 수 없어요.');
        }
        self::fields($body, match ($action) {
            'ship' => ['carrier', 'no'],
            'return', 'deny' => ['reason'],
            default => [],
        });
        $changes = ['state' => $rule[2]];
        if ($action === 'cancel' && $role === 'buyer' && $state === 'accepted' && isset($order['at'])
            && in_array($channel, ['visit', 'pickup', 'trip'], true) && $nowMs >= $order['at']) {
            throw ApiError::conflict('BAD_STATE', '예약 시각이 지났어요.');
        }
        if ($action === 'ship' && ($channel !== 'delivery' || $body !== [])) {
            $carrier = $body['carrier'] ?? null;
            $no = $body['no'] ?? null;
            self::check(in_array($carrier, self::CARRIERS, true) && is_string($no) && preg_match('/^\d{8,14}$/D', $no) === 1);
            $changes['parcel'] = compact('carrier', 'no');
        }
        if ($action === 'done') $changes['doneAt'] = $nowMs;
        if ($action === 'return' && (!isset($order['doneAt']) || $nowMs < $order['doneAt']
            || $nowMs - $order['doneAt'] > self::RETURN_MS)) {
            throw ApiError::conflict('BAD_STATE', '반품 신청 기간을 확인해 주세요.');
        }
        if ($action === 'return' || $action === 'deny') {
            $changes['reason'] = self::text($body['reason'] ?? null, 200);
        }
        if ($action === 'approve') $changes['refunded'] = $order['total'];
        return $changes;
    }
}
