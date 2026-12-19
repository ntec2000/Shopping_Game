<?php
declare(strict_types=1);
// php deploy/talk/tests/OneDeviceTest.php (DB·서버 필요 없음, 가짜 Synapse)
require __DIR__ . '/../talk-api/OneDevice.php';

$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$rate = sys_get_temp_dir() . '/talk-one-' . bin2hex(random_bytes(4));
$cfg = ['synapse' => 'http://127.0.0.1:18008', 'adminToken' => 'admin-token-xyz', 'origin' => 'https://talk.test', 'rateDir' => $rate];
$devices = ['NEW', 'OLD1', 'OLD2']; $sent = []; $adminStatus = 200;
$http = function (string $m, string $url, string $tok, ?array $data) use (&$devices, &$sent, &$adminStatus) {
    if (str_ends_with($url, '/account/whoami')) return match ($tok) { 'user-token-minsu' => [200, ['user_id' => '@minsu:talk.test', 'device_id' => 'NEW']], 'user-token-nodev' => [200, ['user_id' => '@minsu:talk.test']], default => [401, null] };
    if ($tok !== 'admin-token-xyz') return [403, null];
    $sent[] = [$m, $url, $data];
    return $m === 'GET' ? [$adminStatus, ['devices' => array_map(fn ($d) => ['device_id' => $d], $devices)]] : [$adminStatus, []];
};
$h = ['origin' => 'https://talk.test', 'authorization' => 'Bearer user-token-minsu'];
$run = fn (array $hh = [], string $m = 'POST', array $c = []) => (new OneDevice($c + $cfg, $http))->handle($m, $hh + $h, '10.0.0.1');

$check($run([], 'GET')[0] === 405, 'POST만');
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

array_map('unlink', glob("$rate/*") ?: []); @rmdir($rate);
echo "one device: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
