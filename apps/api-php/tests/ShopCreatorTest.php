<?php
declare(strict_types=1);

use Kkb\Http\ApiError;
use Kkb\Services\TalkRelay;

require_once __DIR__ . '/../src/autoload.php';
require_once __DIR__ . '/../src/Services/TalkRelay.php';

$room = '!shop:example.invalid';
$user = '@owner:example.invalid';
$ok = ['roomId' => $room, 'creator' => $user, 'room_type' => 'com.kkakkabatalk.shop'];
$relay = new TalkRelay('https://example.invalid/', str_repeat('k', 32));
$relay->fetch = static function ($url, $headers, $raw) use (&$reply, $room, $user) {
    if (json_decode($raw, true) !== ['action' => 'shop-creator', 'roomId' => $room, 'userId' => $user]
        || !str_starts_with($headers[3], 'X-KKB-Sign: ')) {
        throw new RuntimeException('Unexpected request');
    }
    return $reply;
};
$cases = [
    [200, $ok, 200],
    [200, ['creator' => '@another:example.invalid'] + $ok, 404],
    [200, ['room_type' => 'm.space'] + $ok, 404],
    [200, ['roomId' => '!other:example.invalid'] + $ok, 502],
    [200, null, 502],
    [403, null, 404],
    [404, null, 404],
    [422, null, 502],
    [500, null, 502],
    [200, $ok, 422, 'bad'],
    [200, $ok, 403, $room, ''],
    [200, $ok, 503, $room, $user, new TalkRelay('', '')],
];
foreach ($cases as $i => $case) {
    [$status, $data, $expected] = $case;
    $reply = [$status, $data];
    try {
        ($case[5] ?? $relay)->requireShopCreator($case[3] ?? $room, $case[4] ?? $user);
        $actual = 200;
    } catch (ApiError $e) {
        $actual = $e->status;
    }
    if ($actual !== $expected) throw new RuntimeException("Case $i expected $expected got $actual");
}
$timeouts = [];
$relay->fetch = static function ($url, $headers, $raw, int $timeout) use (&$timeouts, $ok) {
    $data = json_decode($raw, true);
    $timeouts[] = [$data['kind'] ?? $data['action'], $timeout];
    return [200, $ok];
};
foreach (['new', 'cancel', 'return', 'invalid'] as $kind) $relay->orderAlert($user, $kind);
$relay->requireShopCreator($room, $user);
$relay->call('status');
if ($timeouts !== [['new',5], ['cancel',5], ['return',5], ['shop-creator',40], ['status',40]]) {
    throw new RuntimeException('Unexpected relay timeout or action');
}
echo "Talk relay timeout checks passed\n";
echo 'Shop creator: ' . count($cases) . " checks passed\n";
