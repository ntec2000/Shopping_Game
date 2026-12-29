<?php
declare(strict_types=1);
// php deploy/talk/tests/TurnTest.php (가짜 Synapse)
require __DIR__ . '/../talk-api/Turn.php';

$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$rate = sys_get_temp_dir() . '/talk-turn-' . bin2hex(random_bytes(4));
$cfg = ['synapse' => 'http://127.0.0.1:18008', 'origin' => 'https://talk.test', 'rateDir' => $rate, 'turnSecret' => str_repeat('s3', 20), 'turnUris' => ['turn:talk.test:3478?transport=udp', 'turn:talk.test:3478?transport=tcp']];
$sent = [];
$http = function (string $m, string $url, string $tok, ?array $data) use (&$sent) {
    $sent[] = $url;
    return $url === 'http://127.0.0.1:18008/_matrix/client/v3/account/whoami' && $tok === 'user-token-minsu' ? [200, ['user_id' => '@minsu:talk.test']] : [401, null];
};
$h = ['origin' => 'https://talk.test', 'authorization' => 'Bearer user-token-minsu'];
$run = fn (array $hh = [], string $m = 'POST', array $c = []) => (new Turn($c + $cfg, $http))->handle($m, $hh + $h, '10.0.0.1');

$check($run([], 'GET')[0] === 405, 'POST만');
$check($run(['origin' => 'https://evil.test'])[0] === 403, '다른 Origin 거절');
$check($run(['authorization' => 'Bearer wrong-token-123'])[0] === 401, '로그인한 사람만');
$check($run([], 'POST', ['turnSecret' => ''])[0] === 503 && $run([], 'POST', ['turnUris' => []])[0] === 503, '설정이 없으면 꺼짐');
$check($run([], 'POST', ['turnSecret' => 'short'])[0] === 503, '짧은 비밀값은 꺼짐');
$check($run([], 'POST', ['turnSecret' => '', 'turnKeyId' => str_repeat('a1', 16), 'turnApiToken' => 'cf-api-token-0123456789'])[0] === 503, '중계 회사의 열쇠가 남아 있어도 쓰지 않음');
[$s, $r] = $run(); $ice = $r['iceServers'][0] ?? [];
$check($s === 200 && $r['ttl'] === 3600 && count($r['iceServers']) === 1 && $ice['urls'] === $cfg['turnUris'], '이 PC의 중계만 줌');
$check(preg_match('/^(\d+):[0-9a-f]{16}$/', $ice['username'], $m) === 1 && abs((int) $m[1] - time() - 3600) < 5, '1시간짜리이고 회원 아이디가 드러나지 않음');
$check($ice['credential'] === base64_encode(hash_hmac('sha1', $ice['username'], $cfg['turnSecret'], true)) && !str_contains(json_encode($r), $cfg['turnSecret']), '비밀값은 보내지 않음');
sleep(1); $two = $run()[1]['iceServers'][0]['username'];
$check($two !== $ice['username'] && explode(':', $two)[1] === explode(':', $ice['username'])[1], '열쇠를 다시 받아도 한도를 세는 표시는 같음');
$check(array_unique($sent) === ['http://127.0.0.1:18008/_matrix/client/v3/account/whoami'], '바깥 회사에 묻지 않음');
for ($i = 0; $i < 12; $i++) $last = $run()[0];
$check($last === 429, '1분에 10번까지');
array_map('unlink', glob("$rate/*") ?: []); @rmdir($rate);
echo "$pass passed, $fail failed\n";
exit($fail ? 1 : 0);
