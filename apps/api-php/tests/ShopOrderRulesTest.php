<?php
declare(strict_types=1);

use Kkb\Http\ApiError;
use Kkb\Services\ShopOrderRules as Rules;

require __DIR__ . '/../src/autoload.php';

$checks = 0;
function expectOrder(mixed $expected, mixed $actual, string $context = ''): void
{
    global $checks;
    ++$checks;
    if ($expected !== $actual) throw new RuntimeException($context . ' ' . var_export([$expected, $actual], true));
}

function rejectedOrder(callable $call, int $status = 400, string $code = 'BAD_ORDER', string $context = ''): void
{
    try {
        $call();
    } catch (ApiError $e) {
        expectOrder([$status, $code], [$e->status, $e->codeName], $context);
        return;
    }
    throw new RuntimeException("Unexpected success $context");
}

$item = ['goods' => 'g1', 'name' => ' 사과 ', 'price' => 1200, 'qty' => 2];
$order = ['shop' => '!store:example.org', 'channel' => 'parcel', 'lines' => [$item], 'tip' => 100, 'total' => 2500];
$valid = Rules::create($order);
expectOrder('사과', $valid['lines'][0]['name']);
expectOrder(null, $valid['gift']);
expectOrder(4900, Rules::create(['lines' => [$item, $item], 'total' => 4900] + $order)['total']);
expectOrder('@friend:example.org', Rules::create(['channel' => 'gift', 'gift' => '@friend:example.org'] + $order)['gift']);
expectOrder(2000, Rules::create(['at' => 1000, 'until' => 2000] + $order)['until']);
foreach (array_keys($order) as $key) {
    rejectedOrder(fn() => Rules::create(array_diff_key($order, [$key => true])));
}
foreach (array_keys($item) as $key) {
    rejectedOrder(fn() => Rules::create(['lines' => [array_diff_key($item, [$key => true])]] + $order));
}
foreach ([
    ['shop' => ' '], ['channel' => 'other'], ['channel' => 'gift'], ['gift' => '@friend:example.org'],
    ['channel' => 'gift', 'gift' => 'friend'], ['at' => 0], ['until' => 1000], ['at' => 1000, 'until' => 1000],
    ['lines' => []], ['lines' => array_fill(0, 31, $item)], ['lines' => ['item' => $item]], ['lines' => ['item']],
    ['tip' => 1000001], ['tip' => -1], ['total' => '2500'], ['total' => 2500.0], ['total' => PHP_INT_MAX],
] as $patch) rejectedOrder(fn() => Rules::create($patch + $order));
foreach ([
    ['name' => str_repeat('가', 41)], ['name' => "\n"], ['goods' => ''], ['price' => -1], ['price' => true],
    ['qty' => 0], ['qty' => 21], ['qty' => '2'], ['price' => 1000000000],
] as $patch) rejectedOrder(fn() => Rules::create(['lines' => [$patch + $item]] + $order));
foreach (['address', 'phone', 'request', 'account', 'rrn', 'buyer', 'state', 'extra'] as $key) {
    rejectedOrder(fn() => Rules::create([$key => 'x'] + $order));
    rejectedOrder(fn() => Rules::create(['lines' => [[$key => 'x'] + $item]] + $order));
    rejectedOrder(fn() => Rules::transition(['state' => 'placed'] + $order, 'accept', 'seller', [$key => 'x'], 1));
}
rejectedOrder(fn() => Rules::create(['total' => 2499] + $order), 409, 'PRICE_CHANGED');
rejectedOrder(fn() => Rules::create(['lines' => [['price' => 0] + $item]] + $order), 409, 'PRICE_CHANGED');

$now = 1800000000000;
$invoice = ['carrier' => 'cj', 'no' => '0012345678'];
$reason = ['reason' => '파손'];
$channels = ['delivery', 'parcel', 'pickup', 'visit', 'gift', 'trip', 'quote'];
expectOrder($channels, Rules::CHANNELS);
foreach ($channels as $channel) {
    $allowed = [
        'placed' => ['seller.accept' => 'accepted', 'seller.reject' => 'rejected', 'buyer.cancel' => 'canceled'],
        'accepted' => ['seller.cancel'=>'canceled','seller.done' => 'done', 'buyer.cancel' => 'canceled'],
        'cooking' => ['seller.cancel'=>'canceled','seller.done' => 'done'],
        'shipped' => ['seller.done' => 'done'],
        'done' => ['buyer.return' => 'returning'],
        'returning' => ['seller.approve' => 'refunded', 'seller.deny' => 'done'],
        'refunded' => [], 'rejected' => [], 'canceled' => [],
    ];
    if (in_array($channel, ['delivery', 'pickup'], true)) $allowed['accepted']['seller.cook'] = 'cooking';
    if (in_array($channel, ['delivery', 'parcel', 'gift'], true)) {
        $allowed['accepted']['seller.ship'] = $allowed['cooking']['seller.ship'] = 'shipped';
    }
    foreach ($allowed as $state => $edges) {
        $row = compact('state', 'channel') + ['at' => $now + 1, 'doneAt' => $now - 1] + $order;
        foreach (['buyer', 'seller', 'admin', 'system'] as $role) {
            foreach (['accept', 'reject', 'cancel', 'cook', 'ship', 'done', 'return', 'approve', 'deny', 'unknown'] as $do) {
                $context = "$channel $state $role.$do";
                $body = match ($do) { 'ship' => $invoice, 'return', 'deny' => $reason, default => [] };
                $run = fn() => Rules::transition($row, $do, $role, $body, $now);
                if (!isset($edges["$role.$do"])) {
                    rejectedOrder($run, 409, 'BAD_STATE', $context);
                    continue;
                }
                $changes = match ($do) {
                    'ship' => ['parcel' => $invoice],
                    'done' => ['doneAt' => $now],
                    'return', 'deny' => $reason,
                    'approve' => ['refunded' => 2500],
                    default => [],
                };
                expectOrder(['state' => $edges["$role.$do"]] + $changes, $run(), $context);
            }
        }
    }
}
$accepted = ['state' => 'accepted'] + $order;
foreach (['visit', 'pickup', 'trip'] as $channel) {
    $row = ['channel' => $channel, 'at' => $now] + $accepted;
    rejectedOrder(fn() => Rules::transition($row, 'cancel', 'buyer', [], $now), 409, 'BAD_STATE');
}
foreach (['parcel', 'gift'] as $channel) {
    foreach ([[], ['carrier' => 'x'] + $invoice, ['no' => 12345678] + $invoice, ['no' => '1234567'] + $invoice,
        ['no' => '123456789012345'] + $invoice, ['address' => 'x'] + $invoice] as $body) {
        rejectedOrder(fn() => Rules::transition(['channel' => $channel] + $accepted, 'ship', 'seller', $body, $now));
    }
}
expectOrder(['state' => 'shipped'], Rules::transition(['channel' => 'delivery'] + $accepted, 'ship', 'seller', [], $now));
$done = ['state' => 'done', 'doneAt' => $now] + $order;
$deadline = $now + 604800000;
expectOrder('returning', Rules::transition($done, 'return', 'buyer', $reason, $deadline)['state']);
foreach ([$deadline + 1, $now - 1] as $time) {
    rejectedOrder(fn() => Rules::transition($done, 'return', 'buyer', $reason, $time), 409, 'BAD_STATE');
}
foreach ([[], ['reason' => ' '], ['reason' => str_repeat('가', 201)]] as $body) {
    rejectedOrder(fn() => Rules::transition($done, 'return', 'buyer', $body, $now));
    rejectedOrder(fn() => Rules::transition(['state' => 'returning'] + $done, 'deny', 'seller', $body, $now));
}
echo "Shop order rules: $checks checks passed\n";
