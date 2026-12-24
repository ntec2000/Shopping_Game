<?php
declare(strict_types=1);
// php deploy/talk/tests/OneDeviceTest.php (DB·서버 필요 없음, 가짜 Synapse)
require __DIR__ . '/../talk-api/OneDevice.php';

$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$rate = sys_get_temp_dir() . '/talk-one-' . bin2hex(random_bytes(4));
$cfg = ['synapse' => 'http://127.0.0.1:18008', 'adminToken' => 'admin-token-xyz', 'origin' => 'https://talk.test', 'rateDir' => $rate];
$devices = ['NEW', 'OLD1', 'OLD2']; $sent = []; $adminStatus = 200; $told = []; $pushers = [];
$http = function (string $m, string $url, string $tok, ?array $data) use (&$devices, &$sent, &$adminStatus, &$pushers) {
    if (str_ends_with($url, '/account/whoami')) return match ($tok) { 'user-token-minsu' => [200, ['user_id' => '@minsu:talk.test', 'device_id' => 'NEW']], 'user-token-nodev' => [200, ['user_id' => '@minsu:talk.test']], default => [401, null] };
    if ($tok !== 'admin-token-xyz') return [403, null];
    if (str_ends_with($url, '/_synapse/admin/v1/users/%40minsu%3Atalk.test/pushers')) return [200, ['pushers' => $pushers]];
    $sent[] = [$m, $url, $data];
    return $m === 'GET' ? [$adminStatus, ['devices' => array_map(fn ($d) => ['device_id' => $d], $devices)]] : [$adminStatus, []];
};
$h = ['origin' => 'https://talk.test', 'authorization' => 'Bearer user-token-minsu'];
$push = function (array $d) use (&$told) { $told[] = $d; if (count($told) > 1) throw new RuntimeException('push'); };
$run = fn (array $hh = [], string $m = 'POST', array $c = []) => (new OneDevice($c + $cfg, $http, $push))->handle($m, $hh + $h, '10.0.0.1');

$check($run([], 'PUT')[0] === 405, 'POST와 GET만'); $check($run([], 'GET') === [200, ['fails' => 0, 'failAt' => 0]] && $sent === [], 'GET은 보기만'); $check($run(['origin' => 'https://evil.test'], 'GET')[0] === 403, 'GET도 다른 Origin 거절');
$check($run(['origin' => 'https://evil.test'])[0] === 403, '다른 Origin 거절');
$check($run(['authorization' => ''])[0] === 401, '토큰 없으면 401');
$check($run(['authorization' => 'Bearer wrong-token-123'])[0] === 401, 'Synapse가 거절한 토큰 401');
$check($run(['authorization' => 'Bearer user-token-nodev'])[0] === 401 && $sent === [], '내 기기를 모르면 아무것도 지우지 않음');
$check($run([], 'POST', ['synapse' => 'http://10.0.0.5:8008'])[0] === 503 && $sent === [], '관리자 토큰은 이 PC 밖으로 보내지 않음');
$check($run() === [200, ['dropped' => 2]], '다른 기기 둘 로그아웃');
$check($sent[1] === ['POST', 'http://127.0.0.1:18008/_synapse/admin/v2/users/%40minsu%3Atalk.test/delete_devices', ['devices' => ['OLD1', 'OLD2']]], '내 계정의 다른 기기만');
$devices = ['NEW']; $sent = [];
$check($run() === [200, ['dropped' => 0]] && count($sent) === 1, '다른 기기가 없으면 지우지 않음');
$adminStatus = 500;
$check($run()[0] === 502, '관리자 API가 실패하면 알림');
$adminStatus = 200; $run(); $run();
$check($run()[0] === 429, '한 사람 1분 5번까지');

$again = function () use ($rate) { array_map('unlink', glob("$rate/*.rate") ?: []); };
$again(); $devices = ['NEW', 'OLD1']; $sent = []; $pd = ['endpoint' => 'https://fcm.googleapis.com/x', 'auth' => 'a', 'mac' => 'm', 'text' => 'new message'];
$pushers = [['app_id' => Push::APP, 'pushkey' => 'k1', 'data' => $pd + ['login' => 'signed in elsewhere']], ['app_id' => Push::APP, 'pushkey' => 'k2', 'data' => $pd], ['app_id' => 'other.app', 'pushkey' => 'k3', 'data' => $pd], ['app_id' => Push::APP, 'pushkey' => 'k4', 'data' => $pd, 'device_id' => 'NEW']];
$run(); $check($told === [], '알림 설정이 없으면 보내지 않음');
$on = ['push' => ['dir' => 'x', 'url' => 'y']];
$check($run([], 'POST', $on) === [200, ['dropped' => 1]] && array_column($told[0], 'pushkey') === ['k1', 'k2'], '로그아웃된 기기에만 알림');
$check($told[0][0]['data']['text'] === 'signed in elsewhere' && str_starts_with($told[0][1]['data']['text'], '다른 기기에서') && $told[0][0]['data']['mac'] === 'm', '쓰던 말로 알리고 예전 등록은 한국어로');
$check($run([], 'POST', $on) === [200, ['dropped' => 1]], '알림이 실패해도 로그아웃은 됨');
$again(); $sent = []; $now = time();
$check($run(['x-look' => '1']) === [200, ['fails' => 0, 'failAt' => 0]] && $sent === [], '보기만 하면 기기를 지우지 않음');
for ($i = 0; $i < 6; $i++) LocalHttp::loginFails($rate, '@minsu:talk.test', $now, true); LocalHttp::loginFails($rate, '@jiyu:talk.test', $now, true);
$check($run(['x-look' => '1']) === [200, ['fails' => 6, 'failAt' => $now * 1000]], '내 계정의 틀린 횟수만');
$check(!str_contains((string) file_get_contents("$rate/login-fails.json"), 'minsu'), '아이디를 그대로 적지 않음');
$check(LocalHttp::loginFails($rate, '@minsu:talk.test', $now + 90000, true)[0] === 1, '하루 조용하면 새로 셈');
$check(LocalHttp::loginFails($rate, '@jiyu:talk.test', $now + 8 * 86400) === [0, 0], '7일 뒤에는 지움');

array_map('unlink', glob("$rate/*") ?: []); @rmdir($rate);
echo "one device: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
