<?php
declare(strict_types=1);
// php deploy/talk/tests/IdLoginTest.php (가짜 톡 서버)
require __DIR__ . '/../talk-api/IdLogin.php';

$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$dir = sys_get_temp_dir() . '/talk-idl-' . bin2hex(random_bytes(4)); mkdir($dir); mkdir("$dir/rate");
file_put_contents("$dir/handles.json", json_encode(['starlight' => ['u' => '@kakao_123:talk.test', 'k' => 'x', 'at' => 1]]));
$cfg = ['synapse' => 'http://127.0.0.1:18008', 'serverName' => 'talk.test', 'origin' => 'https://talk.test', 'dir' => $dir, 'rateDir' => "$dir/rate"];
$sent = [];
$http = function (string $url, array $data, string $ip) use (&$sent) {
    $sent[] = [$data['identifier']['user'], $ip, $data['device_id'] ?? null];
    $ok = ['@kakao_123:talk.test' => 'right-pass-1', '@minsu:talk.test' => 'minsu-pass-1'];
    return ($ok[$data['identifier']['user']] ?? null) === $data['password'] ? [200, ['user_id' => $data['identifier']['user'], 'access_token' => 'tok', 'device_id' => 'DEV1', 'well_known' => []]] : [403, ['errcode' => 'M_FORBIDDEN', 'error' => 'Invalid password']];
};
$slept = [];
$h = ['origin' => 'https://talk.test', 'sec-fetch-site' => 'same-origin'];
$n = 0; $run = function (array $q, array $hh = [], string $m = 'POST', string $ip = '', ?int $t = null) use ($cfg, $http, $h, &$n, &$slept) { $n++; return (new IdLogin($cfg, $http, function (int $us) use (&$slept) { $slept[] = $us; }))->handle($m, $hh + $h, json_encode($q), $ip ?: "10.0.0.$n", $t ?? 1_800_000_000 + $n * 120); };

$check($run([], [], 'GET')[0] === 405, 'POST만');
$check($run(['id' => 'starlight', 'password' => 'x'], ['origin' => 'https://evil.test'])[0] === 403 && $run(['id' => 'starlight', 'password' => 'x'], ['sec-fetch-site' => 'cross-site'])[0] === 403, '다른 사이트 요청 거절');
[$s, $r] = $run(['id' => 'starlight', 'password' => 'right-pass-1']);
$check($s === 200 && $r === ['user_id' => '@kakao_123:talk.test', 'access_token' => 'tok', 'device_id' => 'DEV1'], '정한 아이디와 맞는 비밀번호면 로그인');
$wrong = $run(['id' => 'starlight', 'password' => 'nope']); $none = $run(['id' => 'nobody_here', 'password' => 'nope']);
$check($wrong === $none && $wrong[0] === 403, '틀린 비밀번호와 없는 아이디는 같은 답');
$check(count($slept) >= 2 && min(array_slice($slept, -2)) > 300_000 && max(array_slice($slept, -2)) <= 400_000, '실패 답은 400ms에 맞춰 기다림');
$check(!str_contains(json_encode($wrong), 'kakao') && !str_contains(json_encode($none), 'kakao'), '실패한 답에 원래 아이디가 없음');
$check(end($sent)[0] === '@nobody_here:talk.test', '없는 아이디도 톡 서버에 물어 시간을 맞춤'); $run(['id' => '한글 이름!', 'password' => 'x']); $check(str_starts_with(end($sent)[0], '@x'), '아이디 모양이 아니어도 톡 서버에 물음');
$check($run(['id' => '@Minsu:talk.test', 'password' => 'minsu-pass-1'])[0] === 200, '원래 아이디로도 로그인');
$run(['id' => 'starlight', 'password' => 'right-pass-1', 'device' => ['user' => '@kakao_123:talk.test', 'id' => 'OLDDEV']]); $check(end($sent)[2] === 'OLDDEV', '같은 계정이면 쓰던 기기를 이어 씀');
$run(['id' => 'starlight', 'password' => 'right-pass-1', 'device' => ['user' => '@someone:talk.test', 'id' => 'OLDDEV']]); $check(end($sent)[2] === null, '다른 계정의 기기는 넘기지 않음');
$run(['id' => 'starlight', 'password' => 'x'], ['x-forwarded-for' => '1.2.3.4'], 'POST', '203.0.113.9'); $check(end($sent)[1] === '203.0.113.9', '밖에서 보낸 주소 머리글은 쓰지 않고 실제 주소를 넘김');
$was = LocalHttp::loginFails("$dir/rate", '@minsu:talk.test', time())[0]; $run(['id' => 'minsu', 'password' => 'nope-1']); $run(['id' => 'minsu', 'password' => 'minsu-pass-1']);
$check(LocalHttp::loginFails("$dir/rate", '@minsu:talk.test', time())[0] === $was + 1, '틀린 비밀번호만 셈');
$last = 0; for ($i = 0; $i < 12; $i++) $last = $run(['id' => 'nobody' . $i, 'password' => 'x'], [], 'POST', '198.51.100.7', 1_900_000_000)[0];
$check($last === 429, '한 주소에서 1분에 10번까지');
$n = 100; $out = []; for ($i = 0; $i < 4; $i++) { $out[] = $run(['id' => 'starlight', 'password' => 'x'], [], 'POST', '198.51.100.20', 1_950_000_000)[0]; $out[] = $run(['id' => 'ghost_user', 'password' => 'x'], [], 'POST', '198.51.100.21', 1_950_000_000)[0]; }
$check($out === [403, 403, 403, 403, 403, 403, 429, 429], '있는 아이디와 없는 아이디 모두 4번째부터 429');
$other = []; for ($i = 0; $i < 5; $i++) $other[] = $run(['id' => 'starlight', 'password' => 'x'], [], 'POST', '203.0.113.' . (50 + $i), 1_950_000_000)[0];
$check($other === [403, 403, 403, 403, 403], '남이 다른 주소에서 내 아이디로 틀려도 아이디만으로는 20번까지 막지 않음');
$many = []; for ($i = 0; $i < 20; $i++) $many[] = $run(['id' => 'starlight', 'password' => 'x'], [], 'POST', '192.0.2.' . $i, 1_950_000_000)[0];
$check(in_array(429, $many, true), '아이디 하나에 1분 20번을 넘으면 막음');
array_map('unlink', glob("$dir/rate/*") ?: []); @rmdir("$dir/rate"); array_map('unlink', glob("$dir/*") ?: []); @rmdir($dir);
echo "id-login: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
