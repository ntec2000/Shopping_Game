<?php
declare(strict_types=1);
// php deploy/talk/tests/TurnTest.php (가짜 Synapse와 가짜 중계 회사)
require __DIR__ . '/../talk-api/Turn.php';

$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$rate = sys_get_temp_dir() . '/talk-turn-' . bin2hex(random_bytes(4));
$cfg = ['synapse' => 'http://127.0.0.1:18008', 'origin' => 'https://talk.test', 'rateDir' => $rate, 'turnKeyId' => str_repeat('a1', 16), 'turnApiToken' => 'cf-api-token-0123456789'];
$sent = [];
$http = function (string $m, string $url, string $tok, ?array $data) use (&$sent) {
    if (str_ends_with($url, '/account/whoami')) return $tok === 'user-token-minsu' ? [200, ['user_id' => '@minsu:talk.test']] : [401, null];
    $sent[] = [$m, $url, $tok, $data];
    return [201, ['iceServers' => [['urls' => ['stun:stun.cloudflare.com:3478', 'stun:stun.cloudflare.com:53']], ['urls' => ['turn:turn.cloudflare.com:3478?transport=udp', 'turn:turn.cloudflare.com:53?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp', 'javascript:alert(1)'], 'username' => 'u1', 'credential' => 'c1']]]];
};
$h = ['origin' => 'https://talk.test', 'authorization' => 'Bearer user-token-minsu'];
$run = fn (array $hh = [], string $m = 'POST', array $c = []) => (new Turn($c + $cfg, $http))->handle($m, $hh + $h, '10.0.0.1');

$check($run([], 'GET')[0] === 405, 'POST만');
$check($run(['origin' => 'https://evil.test'])[0] === 403, '다른 Origin 거절');
$check($run(['authorization' => 'Bearer wrong-token-123'])[0] === 401 && $sent === [], '로그인 안 한 사람에게는 열쇠를 받지 않음');
$check($run([], 'POST', ['turnApiToken' => ''])[0] === 503, '설정이 없으면 꺼짐');
[$s, $r] = $run();
$check($s === 200 && $r['ttl'] === 3600, '1시간 열쇠');
$check($sent[0][1] === 'https://rtc.live.cloudflare.com/v1/turn/keys/' . str_repeat('a1', 16) . '/credentials/generate-ice-servers' && $sent[0][2] === 'cf-api-token-0123456789' && $sent[0][3] === ['ttl' => 3600], '중계 회사에만 API 토큰');
$check($r['iceServers'][1]['urls'] === ['turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp'], '53번 문과 이상한 주소는 뺌');
$check(!str_contains(json_encode($r), 'cf-api-token'), '화면에 API 토큰을 보내지 않음');
// 이 PC의 중계 프로그램을 쓸 때
$own = ['turnSecret' => str_repeat('s3', 20), 'turnUris' => ['turn:talk.test:3478?transport=udp', 'turn:talk.test:3478?transport=tcp']]; $n = count($sent);
[$s, $r] = $run([], 'POST', $own); $ice = $r['iceServers'][0] ?? [];
$check($s === 200 && $ice['urls'] === $own['turnUris'] && count($sent) === $n, '서버 PC 중계: 중계 회사에는 묻지 않음');
$check(preg_match('/^(\d+):[0-9a-f]{16}$/', $ice['username'], $m) === 1 && abs((int) $m[1] - time() - 3600) < 5, '1시간짜리이고 회원 아이디가 드러나지 않음');
$check($ice['credential'] === base64_encode(hash_hmac('sha1', $ice['username'], $own['turnSecret'], true)) && !str_contains(json_encode($r), $own['turnSecret']), '비밀값은 보내지 않음');
$check($run([], 'POST', ['turnSecret' => 'short'] + $own)[0] === 503, '짧은 비밀값은 꺼짐');
$check($run(['authorization' => 'Bearer wrong-token-123'], 'POST', $own)[0] === 401, '서버 PC 중계도 로그인한 사람만');
for ($i = 0; $i < 12; $i++) $last = $run()[0];
$check($last === 429, '1분에 10번까지');
array_map('unlink', glob("$rate/*") ?: []); @rmdir($rate);
echo "$pass passed, $fail failed\n";
exit($fail ? 1 : 0);
