<?php
declare(strict_types=1);
// php deploy/talk/tests/TempPassTest.php (DB·서버 필요 없음, 가짜 Synapse). 보안 검토 문서 7장의 시험을 그대로 옮겼다
require __DIR__ . '/../talk-api/Admins.php';

$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$dir = sys_get_temp_dir() . '/talk-tp-' . bin2hex(random_bytes(4)); mkdir($dir, 0700, true);
$id = fn (string $n) => "@$n:talk.test";
file_put_contents("$dir/handles.json", json_encode(['boss' => ['u' => null, 'k' => hash('sha256', $id('boss')), 'at' => 1]]));
$cfg = ['synapse' => 'http://127.0.0.1:18008', 'origin' => 'https://talk.test', 'serverName' => 'talk.test', 'dir' => $dir, 'rateDir' => "$dir/rate", 'adminToken' => 'admin-token-xyz', 'tempPass' => ['on' => true, 'since' => time() - 90000, 'waitIfDevices' => true]]; // 켠 지 하루가 지난 서버
$resets = []; $seen = ['minsu' => 0, 'jiyu' => 0]; $users = ['minsu' => [], 'jiyu' => [], 'kakao1' => ['external_ids' => [['auth_provider' => 'oidc-kakao', 'external_id' => '1']]], 'sys' => ['user_type' => 'support'], 'gone' => ['deactivated' => true], 'boss' => [], 'minjun' => []];
$http = function (string $m, string $url, string $tok, ?array $d = null) use (&$resets, &$seen, &$users, $id) {
    if (str_ends_with($url, '/whoami')) return str_starts_with($tok, 'token-of-') ? [200, ['user_id' => $id(substr($tok, 9))]] : [401, null];
    if ($tok !== 'admin-token-xyz') return [401, null];
    if (preg_match('#/v2/users/(@[^/]+)/devices$#', rawurldecode($url), $x)) { $n = substr(explode(':', $x[1])[0], 1); return [200, ['devices' => [['device_id' => 'D', 'last_seen_ts' => ($seen[$n] ?? 0) * 1000]]]]; }
    if (preg_match('#/v2/users/(@.+)$#', rawurldecode($url), $x)) { $n = substr(explode(':', $x[1])[0], 1); return isset($users[$n]) ? [200, ['name' => $x[1]] + $users[$n]] : [404, null]; }
    if (str_contains($url, '/reset_password/')) { $resets[] = [rawurldecode(basename($url)), $d]; return [200, []]; }
    return [200, []];
};
$now = 1_800_000_000; $key = '';
file_put_contents("$dir/temp-pass.json", json_encode(['users' => [], 'made' => [], 'changed' => [], 'checked' => []]));
(new Admins($cfg, $http))->setOwner('boss', $now);
$adm = function (array $q, string $who = 'boss', array $c = []) use ($cfg, $http, &$now) { $now += 1; return (new Admins($c + $cfg, $http))->handle('POST', ['origin' => 'https://talk.test', 'authorization' => "Bearer token-of-$who"], json_encode($q), '10.0.0.9', $now); };
$use = function (array $q, string $ip = '10.0.0.7', array $c = []) use ($cfg, $http, &$now) { return TempPass::gate($c + $cfg, 'POST', ['origin' => 'https://talk.test'], json_encode(['do' => 'use'] + $q), $ip, $now, $http, static fn () => null); };
$mine = function (string $do, string $who) use ($cfg, $http, &$now) { return TempPass::gate($cfg, 'POST', ['origin' => 'https://talk.test', 'authorization' => "Bearer token-of-$who"], json_encode(['do' => $do]), '10.0.0.8', $now, $http); };
$issue = function (string $who, bool $checked = true) use ($adm, $id, $dir, &$key, &$now) { $now += 31; if ($checked) TempPass::checked($dir, $id($who), $id('boss'), true, $now); return $adm(['do' => 'tp-issue', 'user' => $id($who), 'how' => 'call', 'code' => TwoStep::code($key, intdiv($now + 1, 30))]); };
$good = 'newpass1234';

// 1. 2단계 인증: 꺼짐, 켠 지 72시간 안, 새 숫자 없이 → 모두 안 됨
$check($adm(['do' => 'tp-issue', 'user' => $id('minsu'), 'how' => 'call'])[1]['code'] === 'NEED_TWO_STEP', '2단계 인증이 꺼진 총관리자는 발행 못 함');
$key = $adm(['do' => '2fa-start'])[1]['key']; $adm(['do' => '2fa', 'code' => TwoStep::code($key, intdiv($now + 1, 30))]);
$check($issue('minsu')[1]['code'] === 'TWO_STEP_NEW', '켠 지 72시간 안에는 발행 못 함');
$now += 72 * 3600 + 60;
$check($adm(['do' => 'tp-issue', 'user' => $id('minsu'), 'how' => 'call'])[1]['code'] === 'BAD_CODE', '숫자 없이는 발행 못 함');
$adm(['do' => '2fa', 'code' => TwoStep::code($key, intdiv($now + 1, 30))]); $now += 31;
$check($adm(['do' => 'tp-issue', 'user' => $id('minsu'), 'how' => 'call'])[1]['code'] === 'BAD_CODE', '12시간 열림 안이어도 발행마다 새 숫자를 물음');
// 2. 일반 관리자, 스위치 꺼짐
$adm(['do' => 'add', 'user' => $id('minjun')]);
$check($adm(['do' => 'tp-issue', 'user' => $id('jiyu'), 'how' => 'call'], 'minjun')[0] === 403, '일반 관리자는 발행 못 함');
$check($adm(['do' => 'tp-issue', 'user' => $id('jiyu')], 'boss', ['tempPass' => ['on' => false]])[1]['code'] === 'DISABLED', '스위치가 꺼져 있으면 발행 못 함');
// 3. 관리자·자기·시스템·탈퇴·간편 로그인 계정 거절
$check($issue('boss')[1]['code'] === 'IS_ADMIN', '자기 자신 거절');
$check($issue('minjun')[1]['code'] === 'IS_ADMIN', '관리자 거절');
$check($issue('sys')[1]['code'] === 'IS_ADMIN', '시스템 계정 거절');
$check($issue('gone')[1]['code'] === 'NOT_ACTIVE', '탈퇴 계정 거절');
$check($issue('kakao1')[1]['code'] === 'SOCIAL', '간편 로그인 회원은 그쪽으로 안내');
$check($issue('nobody')[0] === 404, '없는 아이디');
// 기기를 최근에 쓴 회원: 24시간 기다림, 회원이 볼 수 있고 취소할 수 있음
$seen['jiyu'] = $now - 3600;
$check($issue('jiyu')[0] === 202, '로그인된 기기가 있으면 24시간 기다림');
$check($mine('notice', 'jiyu')[1]['notice']['kind'] === 'wait' && $mine('notice', 'minsu')[1]['notice'] === null, '본인은 요청을 봄, 남의 것은 안 보임');
$check($mine('cancel', 'jiyu')[1]['cancelled'] === true, "회원이 '내가 한 게 아니에요'");
$now += 3600; $check($issue('jiyu')[1]['code'] === 'CANCELLED', '취소하면 발행이 안 됨');
// 기다림이 끝나면 번호
$seen['minsu'] = $now - 3600; $check($issue('minsu')[0] === 202, '민수도 기다림');
$now += 86400; $r = $issue('minsu'); $code = $r[1]['code'] ?? '';
$check($r[0] === 200 && preg_match('/^\d{8}$/', $code) === 1 && $r[1]['expires'] === $now + 600, '기다림이 끝나면 8자리, 10분');
$check($mine('notice', 'minsu')[1]['notice']['kind'] === 'ready', '번호를 만든 것을 본인이 봄');
// 5·6. 같은 답, 약한 비밀번호
$a = $use(['id' => 'minsu', 'code' => '00000000', 'password' => $good]); $b = $use(['id' => 'nobody-here', 'code' => '00000000', 'password' => $good], '10.0.0.6');
$check($a === $b && $a[0] === 403, '없는 아이디와 틀린 번호의 답이 같음');
$check($use(['id' => 'minsu', 'code' => $code, 'password' => 'short1'])[1]['code'] === 'WEAK_PASSWORD' && $use(['id' => 'minsu', 'code' => $code, 'password' => 'abcdefghijk'])[0] === 422 && $use(['id' => 'minsu', 'code' => $code, 'password' => '12345678901'])[0] === 422, '약한 비밀번호 거절');
// 7. 바꾸면 모든 기기 로그아웃, 두 번째 사용 거절
$now += 60; $r = $use(['id' => 'minsu', 'code' => $code, 'password' => $good], '10.0.0.5');
$check($r === [200, ['ok' => true]] && $resets === [[$id('minsu'), ['new_password' => $good, 'logout_devices' => true]]], '새 비밀번호를 넣고 모든 기기 로그아웃');
$check($use(['id' => 'minsu', 'code' => $code, 'password' => $good], '10.0.0.4')[0] === 403 && count($resets) === 1, '두 번째 사용 거절');
$check($mine('notice', 'minsu')[1]['notice']['kind'] === 'changed', '바뀐 것을 7일 동안 본인에게 보여 줌');
$check($adm(['do' => 'add', 'user' => $id('minsu')])[1]['code'] === 'RECENT_RESET', '바꾼 지 7일 안이면 관리자로 지정 못 함');
// 4. 10분 지남, 5번 틀림 (하루 수를 넘지 않게 다음 날)
$now += 86400; $users['hana'] = []; $seen['hana'] = 0; $code2 = $issue('hana')[1]['code'] ?? '';
$now += 601; $check($code2 !== '' && $use(['id' => 'hana', 'code' => $code2, 'password' => $good], '10.1.0.1')[0] === 403 && count($resets) === 1, '10분 1초 뒤 거절');
$users['ivy'] = []; $seen['ivy'] = 0; $code3 = $issue('ivy')[1]['code'] ?? '';
for ($i = 0; $i < 5; $i++) { $now += 61; $use(['id' => 'ivy', 'code' => sprintf('%08d', ((int) $code3 + 1 + $i) % 100_000_000), 'password' => $good], "10.2.0.$i"); }
$now += 61; $check($code3 !== '' && $use(['id' => 'ivy', 'code' => $code3, 'password' => $good], '10.2.1.1')[0] === 403 && count($resets) === 1, '5번 틀리면 맞는 번호도 거절');
// 쓰는 사이 관리자가 됨: 쓸 때 다시 확인
$users['dora'] = []; $seen['dora'] = 0; $code4 = $issue('dora')[1]['code'] ?? '';
LocalHttp::store($dir, 'admins', [], function (array $x) use ($id) { $x['admins'][$id('dora')] = ['at' => 1, 'by' => 'x']; return $x; });
$check($code4 !== '' && $use(['id' => 'dora', 'code' => $code4, 'password' => $good], '10.3.0.1')[0] === 403 && count($resets) === 1, '번호를 만든 뒤 관리자가 되면 쓸 때 거절');
LocalHttp::store($dir, 'admins', [], function (array $x) use ($id) { unset($x['admins'][$id('dora')]); return $x; });
// 동시에 두 번: '쓰는 중'으로 바뀐 번호는 다른 요청이 쓰지 못함
$users['eve'] = []; $seen['eve'] = 0; $code5 = $issue('eve')[1]['code'] ?? '';
$inner = null; $race = function (string $m, string $url, string $tok, ?array $d = null) use ($http, &$inner, $use, $code5, $good) { if (str_contains($url, '/reset_password/') && $inner === null) $inner = $use(['id' => 'eve', 'code' => $code5, 'password' => $good], '10.4.0.2'); return $http($m, $url, $tok, $d); };
$r = TempPass::gate($cfg, 'POST', ['origin' => 'https://talk.test'], json_encode(['do' => 'use', 'id' => 'eve', 'code' => $code5, 'password' => $good]), '10.4.0.1', $now, $race, static fn () => null);
$check($code5 !== '' && $r[0] === 200 && ($inner[0] ?? 0) === 403 && count($resets) === 2, '동시에 두 번 와도 하나만');
// 하루 5건 (hana, ivy, dora, eve 다음 하나 더 되고 그다음은 막힘)
foreach (['p1', 'p2'] as $n) { $users[$n] = []; $seen[$n] = 0; }
$check($issue('p1')[0] === 200 && $issue('p2')[1]['code'] === 'DAY_LIMIT', '하루 5건까지');
// 8. 기록에 번호·비밀번호가 없음
$log = (string) file_get_contents("$dir/temp-pass.log") . (string) file_get_contents("$dir/admins.json") . (string) file_get_contents("$dir/temp-pass.json");
$check(!str_contains($log, $code) && !str_contains($log, $code2) && !str_contains($log, $good) && str_contains($log, '"do":"used"') && str_contains($log, '"how":"call"'), '기록에 번호·비밀번호가 없음');
$check(is_file("$dir/temp-pass.key") && !str_contains((string) file_get_contents("$dir/temp-pass.json"), trim((string) file_get_contents("$dir/temp-pass.key"))), '열쇠는 표와 다른 파일');
$check(count($adm(['do' => 'tp-log'])[1]['log']) > 5 && $adm(['do' => 'tp-log'], 'minjun')[0] === 403, '총관리자만 기록을 봄');
// 이름·전화번호 맞춰 보기: 맞음/아님만
Person::claim($dir, Person::plain('김지유', '010-2222-3333'), $id('jiyu'));
$t1 = $adm(['do' => 'tp-person', 'user' => $id('jiyu'), 'name' => '김지유', 'phone' => '01022223333'])[1]; $t2 = $adm(['do' => 'tp-person', 'user' => $id('jiyu'), 'name' => '김지유', 'phone' => '01099999999'])[1];
$check($t1['match'] === true && $t2['match'] === false && array_keys($t1) === ['match', 'left'] && is_int($t1['left']), '이름·번호는 맞음/아님만(오늘 남은 수와 함께)');
$check(!str_contains((string) file_get_contents("$dir/admins.json"), '2222'), '맞춰 본 번호는 적지 않음');
// 2단계 인증 강제 스위치: 꺼진 관리자는 목록(켜는 화면)만
$check($adm(['do' => 'members'], 'minjun', ['requireTwoStep' => true])[1]['code'] === 'NEED_TWO_STEP' && $adm(['do' => 'list'], 'minjun', ['requireTwoStep' => true])[0] === 200 && ($adm(['do' => 'members'], 'minjun')[1]['code'] ?? '') !== 'NEED_TWO_STEP', '2단계 인증 강제는 스위치로, 켜는 화면은 열림');
$check($use(['id' => 'x', 'code' => '12345678', 'password' => $good], '10.9.9.9', ['tempPass' => ['on' => false]])[1]['code'] === 'DISABLED', '꺼지면 회원 쪽도 안 됨');
$check(TempPass::gate(['tempPass' => ['on' => false]] + $cfg, 'POST', ['origin' => 'https://talk.test', 'authorization' => 'Bearer token-of-minsu'], '{"do":"notice"}', '10.0.0.8', $now, $http) === [200, ['notice' => null, 'off' => true]], '꺼져 있으면 알림 대신 꺼짐만 알려 앱이 묻기를 쉰다');

// 점검에서 나온 고침
$now += 3 * 86400;
$users['q1'] = []; $seen['q1'] = 0;
$check($issue('q1', false)[1]['code'] === 'NOT_CHECKED', '이름·번호를 맞춰 보지 않으면 발행 못 함');
$adm(['do' => 'tp-person', 'user' => $id('jiyu'), 'name' => '김지유', 'phone' => '01099999999']);
$check(!isset(json_decode((string) file_get_contents("$dir/temp-pass.json"), true)['checked'][$id('jiyu')]), '아님이 나오면 확인을 지움');
$seen['minsu'] = $now; $check($issue('minsu')[0] === 202 && $mine('notice', 'minsu')[1]['notice']['kind'] === 'wait', '바뀐 지 7일 안이어도 새 요청을 먼저 보임');
$now += 2 * 86400 + 60; $check($issue('minsu')[0] === 202, '기다림이 끝나고 24시간이 지나면 다시 기다림');
$users['r1'] = []; $seen['r1'] = $now; $now += 3 * 86400; $seen['r1'] = $now;
$issue('r1'); $now += 86400; $c1 = $issue('r1')[1]['code'] ?? '';
$now += 601; $use(['id' => 'r1', 'code' => $c1, 'password' => $good], '10.4.0.1');
$r = $issue('r1'); $check($c1 !== '' && $r[0] === 200 && isset($r[1]['code']), '시간을 놓치면 그날 한 번 더(다시 기다리지 않음)');
$check($issue('r1')[1]['code'] === 'USER_LIMIT', '세 번째는 막힘');
$check(TempPass::refuse(['name' => $id('rel')], $id('rel'), $id('boss'), ['released' => [$id('rel') => $now - 10], 'log' => []], [], TempPass::opts($cfg), $now) === 'RELEASED', '풀기 기록은 따로 둔 시각으로 막음');
Person::claim($dir, Person::plain('박풀기', '010-5555-6666'), $id('rel'));
$adm(['do' => 'release', 'name' => '박풀기', 'phone' => '01055556666']);
$check(isset(json_decode((string) file_get_contents("$dir/admins.json"), true)['released'][$id('rel')]), '풀기 시각을 잘리지 않는 곳에 남김');
$dir2 = $dir . '/other'; mkdir($dir2, 0700); file_put_contents("$dir2/handles.json", file_get_contents("$dir/handles.json"));
(new Admins(['dir' => $dir2] + $cfg, $http))->setOwner('boss', $now);
$r = (new Admins(['dir' => $dir2] + $cfg, $http))->handle('POST', ['origin' => 'https://talk.test', 'authorization' => 'Bearer token-of-boss'], json_encode(['do' => 'tp-person', 'user' => $id('jiyu'), 'name' => '김지유', 'phone' => '01022223333']), '10.0.0.9', $now);
$check(($r[1]['code'] ?? '') === 'NEED_TWO_STEP', '2단계 인증을 끈 총관리자는 이름·번호도 못 맞춰 봄');

// 재점검 고침
$f = "$dir/temp-pass-changed.json";
$check(is_file($f) && isset(TempPass::changedMap($dir)[$id('minsu')]), '바뀐 시각은 작은 파일에 따로');
$check(file_get_contents($f) === file_get_contents("$f.bak"), '.bak은 본 파일과 늘 같은 내용(본 파일이 깨져도 마지막 회원이 빠지지 않음)');
file_put_contents($f, '{broken'); $check(isset(TempPass::changedMap($dir)[$id('minsu')]), '본 파일이 깨지면 .bak을 읽음');
file_put_contents("$f.bak", '{broken'); $thrown = false; try { TempPass::changedMap($dir); } catch (RuntimeException) { $thrown = true; } $check($thrown, '둘 다 깨지면 막음(지우기만 해서 옛 쿠키가 살아나지 않게)');
file_put_contents($f, json_encode([$id('minsu') => 1])); file_put_contents("$f.bak", json_encode([$id('minsu') => 1]));
$now += 3 * 86400; $users['u1'] = []; $seen['u1'] = 0; $cu = $issue('u1')[1]['code'] ?? '';
$http2 = function (string $m, string $url, string $tok, ?array $d = null) use ($http) { return str_contains($url, '/reset_password/') ? [0, null] : $http($m, $url, $tok, $d); };
TempPass::gate($cfg, 'POST', ['origin' => 'https://talk.test'], json_encode(['do' => 'use', 'id' => 'u1', 'code' => $cu, 'password' => $good]), '10.5.0.1', $now, $http2, static fn () => null);
$check(isset(TempPass::changedMap($dir)[$id('u1')]), '바꾸기 결과를 모르면 바뀐 시각을 남김(쇼핑은 끊김)');
$now += 86400; $users['u2'] = []; $seen['u2'] = 0; $cu2 = $issue('u2')[1]['code'] ?? '';
$http3 = function (string $m, string $url, string $tok, ?array $d = null) use ($http) { return str_contains($url, '/reset_password/') ? [400, []] : $http($m, $url, $tok, $d); };
TempPass::gate($cfg, 'POST', ['origin' => 'https://talk.test'], json_encode(['do' => 'use', 'id' => 'u2', 'code' => $cu2, 'password' => $good]), '10.5.0.2', $now, $http3, static fn () => null);
$check(!isset(TempPass::changedMap($dir)[$id('u2')]), '확실히 안 바뀌었으면 바뀐 시각을 지움');
$users['u3'] = []; $seen['u3'] = $now; $now += 86400; $seen['u3'] = $now; $issue('u3'); $now += 86400; $issue('u3'); $now += 700;
$r = $issue('u3'); $check($r[0] === 200 && isset($r[1]['code']), '번호를 안 넣고 10분이 지나도 다시 기다리지 않음');
$dir3 = $dir . '/warm'; mkdir($dir3, 0700); $warm = $cfg; $warm['tempPass']['since'] = $now - 3600;
$check(TempPass::issue($dir3, $id('u3'), $id('boss'), 'call', false, TempPass::opts($warm), $now)[0] === 'warming', '켠 시각부터 24시간은 만들지 않음(처음 누른 때가 아니라)');
$warm['tempPass']['since'] = ''; $check(TempPass::issue($dir3, $id('u3'), $id('boss'), 'call', false, TempPass::opts($warm), $now)[0] === 'nosince', '켠 시각이 없으면 막음');
$warm['tempPass']['since'] = (new DateTimeImmutable('@' . ($now + 7200)))->setTimezone(new DateTimeZone('Asia/Seoul'))->format('Y-m-d H:i'); $check(TempPass::issue($dir3, $id('u3'), $id('boss'), 'call', false, TempPass::opts($warm), $now)[0] === 'nosince', '켠 시각이 앞날이면 막음');
$check(TempPass::opts(['tempPass' => ['since' => '2026-12-24 09:00']])['since'] === 1798070400, '한국 시각 글로 적어도 읽음');
$check(TempPass::opts(['tempPass' => ['since' => '2026-12-24 25:99']])['since'] === null && TempPass::opts(['tempPass' => ['since' => '2026-02-30 09:00']])['since'] === null, '없는 시각(25:99, 2월 30일)은 막음');

foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST) as $f) $f->isDir() ? rmdir((string) $f) : unlink((string) $f);
rmdir($dir);
echo "temp-pass $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
