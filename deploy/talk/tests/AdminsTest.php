<?php
declare(strict_types=1);
// php deploy/talk/tests/AdminsTest.php (DB·서버 필요 없음, 가짜 Synapse)
require __DIR__ . '/../talk-api/Admins.php';

$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$dir = sys_get_temp_dir() . '/talk-admins-' . bin2hex(random_bytes(4)); mkdir($dir, 0700, true);
$id = fn (string $n) => "@$n:talk.test";
$row = fn (string $n, bool $nick = false) => ['u' => $nick ? $id($n) : null, 'k' => hash('sha256', $id($n)), 'at' => 1];
file_put_contents("$dir/handles.json", json_encode(['boss' => $row('boss'), 'bigboss' => $row('boss', true), 'minsu' => $row('minsu'), 'jiyu' => $row('jiyu')]));
$cfg = ['synapse' => 'http://127.0.0.1:18008', 'origin' => 'https://talk.test', 'serverName' => 'talk.test', 'dir' => $dir];
$sent = [];
$http = function (string $m, string $url, string $tok, ?array $data = null) use (&$sent, $id) {
    if (str_ends_with($url, '/whoami')) return match (true) { $tok === 'admin-token-xyz' => [200, ['user_id' => $id('system')]], str_starts_with($tok, 'token-of-') => [200, ['user_id' => $id(substr($tok, 9))]], default => [401, null] };
    if (str_contains($url, '/profile/')) return [403, null];
    if (str_contains($url, '/v2/users/')) { $u = rawurldecode(basename($url)); return $u === $id('ghost') ? [404, null] : [200, ['name' => $u, 'locked' => $data['locked'] ?? false]]; }
    if (str_contains($url, '/suspend/')) { $sent[] = [$url, $tok, $data]; return [200, []]; }
    return [200, ['total' => 1]];
};
$now = 1_800_000_000;
$run = function (string $do, ?string $user = null, string $who = 'boss', array $more = [], array $hh = [], string $m = 'POST') use ($cfg, $http, &$now) { $now += 60; return (new Admins($more + $cfg, $http))->handle($m, $hh + ['origin' => 'https://talk.test', 'authorization' => "Bearer token-of-$who"], json_encode(['do' => $do] + ($user === null ? [] : ['user' => $user])), '10.0.0.1', $now); };
$token = ['adminToken' => 'admin-token-xyz'];

$check($run('me')[1] === ['role' => null] && $run('list')[0] === 403 && $run('add', $id('boss'))[0] === 403, '총관리자를 정하기 전에는 아무도 관리자가 아님');
try { (new Admins($cfg, $http))->setOwner('nobody', $now); $check(false, '없는 아이디 거절'); } catch (DomainException) { $check($run('me', null, 'nobody')[1] === ['role' => null], '없는 아이디는 총관리자로 못 정함'); }
$check((new Admins($cfg, $http))->setOwner('@BigBoss', $now) === $id('boss') && $run('me')[1] === ['role' => 'owner'], '새로 정한 아이디로도 총관리자 정하기');
$check($run('me', null, 'boss', [], [], 'GET')[0] === 405 && $run('me', null, 'boss', [], ['origin' => 'https://evil.test'])[0] === 403 && $run('me', null, 'boss', [], ['authorization' => 'Bearer wrong-token-1'])[0] === 401, 'POST, 같은 주소, 로그인만');
$check($run('owner', $id('minsu'))[0] === 400, '웹에서는 총관리자를 못 바꿈');
$check($run('add', $id('minsu'), 'minsu')[0] === 403, '스스로 관리자가 되지 못함');
$check($run('add', $id('future'))[0] === 404 && $run('add', '@minsu:evil.test')[0] === 422 && $run('add', $id("minsu\n"))[0] === 422 && $run('add')[0] === 422, '없는 사람, 다른 서버, 틀린 모양 거절');
$r = $run('add', $id('minsu'));
$check($r[0] === 200 && array_column($r[1]['admins'], 'role', 'user') === [$id('boss') => 'owner', $id('minsu') => 'admin'], '관리자로 지정');
$check($run('me', null, 'minsu')[1] === ['role' => 'admin'] && $run('list', null, 'minsu')[0] === 200, '지정된 사람은 관리자 화면을 봄');
$check($run('add', $id('jiyu'), 'minsu')[1]['code'] === 'OWNER_ONLY' && $run('remove', $id('boss'), 'minsu')[0] === 403, '관리자는 다른 관리자를 만들거나 총관리자를 해제하지 못함');
$check($run('remove', $id('boss'))[0] === 409 && $run('add', $id('boss'))[0] === 409, '총관리자는 앱에서 바꿀 수 없음');
$check($run('suspend', $id('jiyu'), 'minsu')[1]['code'] === 'DISABLED' && $run('status', null, 'minsu')[0] === 503, '관리자 토큰이 없으면 이용 정지는 꺼짐');
$check($run('suspend', $id('jiyu'), 'minsu', $token)[0] === 200 && $sent[0][1] === 'admin-token-xyz' && $sent[0][2] === ['suspend' => true], '관리자가 회원 이용 정지');
$check($run('lift', $id('jiyu'), 'minsu', $token)[0] === 200 && $sent[1][2] === ['suspend' => false], '정지 풀기');
$check($run('suspend', $id('boss'), 'minsu', $token)[0] === 403 && $run('suspend', $id('minsu'), 'boss', $token)[0] === 403 && $run('suspend', $id('ghost'), 'boss', $token)[0] === 404 && count($sent) === 2, '관리자와 없는 사람은 정지하지 않음');
$check($run('suspend', $id('minsu'), 'jiyu', $token)[0] === 403 && $run('status', null, 'jiyu', $token)[0] === 403, '보통 회원은 못 함');
$check($run('add', $id('ghost'), 'boss', $token)[0] === 404 && $run('add', $id('someone'), 'boss', $token)[0] === 200, '토큰이 있으면 톡 서버에서 가입 확인');
$check($run('status', null, 'minsu', $token)[1]['server']['users'] === 1, '서버 현황');
$check(array_column($run('list')[1]['log'], 'do') === ['add', 'lift', 'suspend', 'add', 'owner'], '누가 무엇을 했는지 남음');
$check($run('remove', $id('minsu'))[0] === 200 && $run('list', null, 'minsu')[0] === 403, '해제하면 바로 못 씀');
$run('add', $id('minsu')); $check($run('remove', $id('minsu'), 'minsu')[1] === ['role' => null, 'admins' => [], 'log' => []], '스스로 그만두기');
$rel = fn (string $who, array $q) => (new Admins($cfg, $http))->handle('POST', ['origin' => 'https://talk.test', 'authorization' => "Bearer token-of-$who"], json_encode(['do' => 'release'] + $q), '10.0.0.4', $now += 60);
$p = Person::plain('홍길동', '010-1234-5678'); $q = ['name' => '홍 길동', 'phone' => '+82 10 1234 5678'];
Person::claim($dir, $p, $id('squat'));
$check($rel('jiyu', $q)[0] === 403 && $rel('boss', ['name' => '홍길동'])[0] === 422, '이름·전화번호 풀기는 관리자만, 둘 다 적어야 함');
$check($rel('boss', $q) === [200, ['user' => $id('squat')]] && $rel('boss', $q)[0] === 404, '남이 먼저 적은 이름·전화번호 풀기');
$check(!Person::claim($dir, $p, $id('squat')) && Person::claim($dir, $p, $id('real')) && !Person::claim($dir, $p, $id('squat')), '풀린 계정은 다시 못 적고 본인은 적을 수 있음');
// 가입 대기: 초대제를 켠 뒤 가입했고 아직 확인되지 않은 사람만
file_put_contents("$dir/desk.json", json_encode(['inviteOnly' => true, 'inviteSince' => 1000, 'stopped' => [$id('bad') => 5]])); file_put_contents("$dir/invites.json", json_encode(['in' => [$id('okay') => 1], 'codes' => []]));
$born = ['wait1' => 2000, 'okay' => 2000, 'bad' => 2000, 'boss' => 2000, 'kkb-system-1' => 2000, 'old' => 500]; $freed = [];
$h2 = function (string $m, string $url, string $tok, ?array $d = null) use ($http, $born, &$freed, $id) {
    if (str_contains($url, '/v2/users?')) return [200, ['total' => count($born), 'users' => array_map(fn ($n) => ['name' => $id($n), 'displayname' => $n, 'creation_ts' => $born[$n] * 1000], array_keys($born))]];
    if (str_contains($url, '/suspend/')) { $freed[] = [rawurldecode(basename($url)), $d['suspend']]; return [200, []]; }
    if (str_contains($url, '/v2/users/')) { $n = preg_match('/@([^:]+):/', rawurldecode($url), $x) ? $x[1] : ''; return isset($born[$n]) ? [200, ['name' => $id($n), 'creation_ts' => $born[$n]]] : [404, null]; }
    return $http($m, $url, $tok, $d);
};
$wr = function (array $q, string $who = 'boss', array $c = []) use ($cfg, $h2, $token, &$now) { $now += 60; return (new Admins($c + $token + $cfg, $h2))->handle('POST', ['origin' => 'https://talk.test', 'authorization' => "Bearer token-of-$who"], json_encode($q), '1.1.1.1', $now); };
$names = fn (array $r) => array_column($r[1]['users'], 'name');
$check($names($wr(['do' => 'members', 'only' => 'wait'])) === ['wait1'], '가입 대기 회원만 보기');
$check(array_column($wr(['do' => 'members'])[1]['users'], 'wait', 'name') === ['wait1' => true, 'okay' => false, 'bad' => false, 'boss' => false, 'kkb-system-1' => false, 'old' => false], '전체 목록의 대기 표시');
foreach (['okay', 'bad', 'old', 'ghost2'] as $n) $check($wr(['do' => 'admit', 'user' => $id($n)])[0] === 409, "대기 중이 아닌 사람은 허락하지 않음: $n");
$check($wr(['do' => 'admit', 'user' => $id('wait1')], 'jiyu')[0] === 403 && $wr(['do' => 'admit', 'user' => $id('wait1')], 'boss', ['adminToken' => ''])[0] === 503 && $freed === [], '보통 회원은 허락하지 못함');
$check($wr(['do' => 'admit', 'user' => $id('wait1')])[0] === 200 && $freed === [[$id('wait1'), false]], '가입 허락');
$check($names($wr(['do' => 'members', 'only' => 'wait'])) === [] && $wr(['do' => 'admit', 'user' => $id('wait1')])[0] === 409 && $wr(['do' => 'list'])[1]['log'][0]['do'] === 'admit', '허락하면 대기에서 빠지고 기록이 남음');
file_put_contents("$dir/invites.json", json_encode(['in' => [], 'codes' => []])); file_put_contents("$dir/desk.json", json_encode(['inviteOnly' => false])); $check($names($wr(['do' => 'members', 'only' => 'wait'])) === [], '초대제가 꺼져 있으면 대기가 없음');
$check(TwoStep::code('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', intdiv(59, 30)) === '287082' && TwoStep::code('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', intdiv(1111111109, 30)) === '081804', '표준 예시와 같은 숫자');
$two = function (string $do, ?string $code = null, string $who = 'minsu') use ($cfg, $http, &$now) { return (new Admins($cfg, $http))->handle('POST', ['origin' => 'https://talk.test', 'authorization' => "Bearer token-of-$who"], json_encode(['do' => $do] + ($code === null ? [] : ['code' => $code])), '127.0.0.9', $now); };
$now += 600; $run('add', $id('minsu')); $key = $two('2fa-start')[1]['key']; $bad = fn () => sprintf('%06d', ((int) TwoStep::code($key, intdiv($now, 30)) + 500_000) % 1_000_000);
$check($two('list')[1]['two'] === false && $two('2fa', $bad())[1]['code'] === 'BAD_CODE' && $two('list')[0] === 200, '숫자를 맞히기 전에는 켜지지 않음');
$good = TwoStep::code($key, intdiv($now, 30)); $check($two('2fa', $good)[0] === 200 && $two('list')[1]['two'] === true && $two('2fa-start')[0] === 409, '숫자를 맞히면 켜지고 열쇠를 다시 주지 않음');
$check($two('2fa-off', $good)[0] === 403, '같은 숫자는 한 번만');
$check(TwoStep::state($dir, $id('minsu'), 'another-token', $now) === 'need' && $two('2fa-start', null, 'jiyu')[0] === 403, '다른 로그인은 다시 묻고, 관리자가 아니면 못 켬');
$now += 13 * 3600; $check($two('list')[1]['code'] === 'NEED_CODE' && $two('members')[0] === 403 && $two('policy')[0] === 403 && $two('me')[1] === ['role' => 'admin'] && $run('list')[0] === 200, '12시간 뒤에는 숫자가 있어야 하고, 켜지 않은 관리자는 그대로');
for ($i = 0; $i < 5; $i++) $two('2fa', $bad()); $check($two('2fa', TwoStep::code($key, intdiv($now, 30)))[0] === 429, '다섯 번 틀리면 맞는 숫자도 쉼');
$now += 901; $check($two('2fa', TwoStep::code($key, intdiv($now, 30)))[0] === 200 && $two('list')[0] === 200, '15분 뒤에 다시');
// 사업자등록증 보기 서명표: 2단계 인증을 맞힌 관리자에게만, 그 사진 하나와 그 관리자, 60초
$sec = str_repeat('t', 40); $tk = fn (string $who, array $q, array $c = ['talkAdmin' => ['secret' => 'x']]) => (new Admins($c + $cfg, $http))->handle('POST', ['origin' => 'https://talk.test', 'authorization' => "Bearer token-of-$who"], json_encode(['do' => 'shopdoc-ticket'] + $q), '10.0.0.9', $now += 60);
$doc = str_repeat('ab', 16); $ok = $tk('minsu', ['doc' => $doc], ['talkAdmin' => ['secret' => $sec]]);
[$pl, $sg] = explode('.', (string) ($ok[1]['ticket'] ?? '.')); $t = json_decode((string) base64_decode(strtr($pl, '-_', '+/')), true);
$check($ok[0] === 200 && hash_equals(hash_hmac('sha256', "shopdoc-ticket\n" . $pl, $sec), $sg) && $t['a'] === $id('minsu') && $t['d'] === $doc && $t['w'] === 'view' && $t['e'] === $now + 120 &&  strlen($t['n']) === 32, '서명표: 그 관리자·그 사진·60초');
$check($tk('minsu', ['doc' => $doc])[0] === 503 && $tk('minsu', ['doc' => 'x'], ['talkAdmin' => ['secret' => $sec]])[0] === 422, '비밀값이 짧으면 꺼짐, 사진 번호 확인');
$rm = $tk('minsu', ['doc' => $doc, 'act' => 'remove'], ['talkAdmin' => ['secret' => $sec]]); $t2 = json_decode((string) base64_decode(strtr(explode('.', $rm[1]['ticket'])[0], '-_', '+/')), true);
$check($t2['w'] === 'remove' && $tk('minsu', ['doc' => $doc, 'act' => 'drop'], ['talkAdmin' => ['secret' => $sec]])[0] === 422, '할 일(보기·확인·지우기)이 표에 묶이고 다른 일은 거절');
$check($tk('minsu', ['doc' => 'settings', 'act' => 'save'], ['talkAdmin' => ['secret' => $sec]])[0] === 200 && $tk('minsu', ['doc' => 'settings', 'act' => 'remove'], ['talkAdmin' => ['secret' => $sec]])[0] === 422, '운영 설정 저장 서명표');
$la = $tk('minsu', ['doc' => 'lineads', 'act' => 'save'], ['talkAdmin' => ['secret' => $sec]]); $t3 = json_decode((string) base64_decode(strtr(explode('.', $la[1]['ticket'] ?? '.')[0], '-_', '+/')), true);
$check(($t3['d'] ?? '') === 'lineads' && $t3['w'] === 'save' && $tk('minsu', ['doc' => 'lineads', 'act' => 'remove'], ['talkAdmin' => ['secret' => $sec]])[0] === 422 && $tk('minsu', ['doc' => $doc, 'act' => 'save'], ['talkAdmin' => ['secret' => $sec]])[0] === 422, '광고줄 저장 표는 저장에만');
$check($tk('boss', ['doc' => $doc], ['talkAdmin' => ['secret' => $sec]])[1]['code'] === 'NEED_TWO_STEP' && $tk('jiyu', ['doc' => $doc], ['talkAdmin' => ['secret' => $sec]])[0] === 403, '2단계 인증이 없거나 관리자가 아니면 못 받음');
// 회원 상세의 신상: 2단계 인증, 가린 값, 총관리자만 까닭을 적고 다 보기, 동의한 것만, 볼 때마다 기록
$ad = ['com.kkakkabatalk.my_info' => ['name' => '홍길동', 'phone' => '010-1234-5678', 'zip' => '01234', 'addr' => '서울 시험구 가상로 1', 'addr2' => '101호', 'agreed' => 'v6', 'at' => 7000], 'com.kkakkabatalk.profile2' => ['birthday' => ['y' => 1990, 'm' => 3, 'd' => 4], 'memo' => 'secret-note'], 'com.kkakkabatalk.consent' => ['v' => 'v6', 'at' => 7000, 'loc' => 0, 'ads' => 7100]];
$h3 = function (string $m, string $url, string $tok, ?array $d = null) use ($http, &$ad) { return str_ends_with($url, '/accountdata') ? [200, ['account_data' => ['global' => $ad, 'rooms' => []]]] : $http($m, $url, $tok, $d); };
$pv = function (array $q, string $who = 'minsu') use ($cfg, $h3, $token, $id, &$now) { return (new Admins($token + $cfg, $h3))->handle('POST', ['origin' => 'https://talk.test', 'authorization' => "Bearer token-of-$who"], json_encode(['do' => 'person', 'user' => $id('jiyu')] + $q), '10.0.0.8', $now); };
$v = $pv([]); $check($v[0] === 200 && $v[1]['row'] === ['name' => '홍*동', 'phone' => '***-****-5678', 'birth' => '1990-**-**', 'addr' => '서울 시험구 ***'] && $v[1]['opt'] === ['loc' => null, 'mkt' => null, 'ads' => 7100, 'night' => null], '신상은 가려서 보임');
$check(!str_contains((string) json_encode($v), 'secret-note') && $pv(['open' => true, 'why' => '본인 확인'])[1]['code'] === 'OWNER_ONLY', '다른 계정 값은 주지 않고, 다 보기는 총관리자만');
$check($pv([], 'boss')[1]['code'] === 'NEED_TWO_STEP' && $pv([], 'jiyu')[1]['code'] === 'NOT_ADMIN', '2단계 인증이 없거나 관리자가 아니면 못 봄');
$bk = $two('2fa-start', null, 'boss')[1]['key']; $two('2fa', TwoStep::code($bk, intdiv($now, 30)), 'boss');
$check($pv(['open' => true], 'boss')[1]['code'] === 'BAD_REASON' && $pv(['open' => true, 'why' => '문의 본인 확인'], 'boss')[1]['row']['phone'] === '010-1234-5678', '까닭을 적어야 다 보임');
$lg = $two('list', null, 'boss')[1]['log'][0]; $check($lg['do'] === 'person-open' && $lg['by'] === $id('boss') && $lg['user'] === $id('jiyu') && $lg['what'] === '문의 본인 확인', '누가 언제 누구를 왜 봤는지 남음'); $vl = file("$dir/person-views.jsonl"); $check(count($vl) === 2 && str_contains(end($vl), '문의 본인 확인') && !str_contains(implode('', $vl), '5678'), '열람 기록은 따로 쌓이고 본 값은 적지 않음');
unset($ad['com.kkakkabatalk.my_info']['agreed']); $v = $pv([]); $check($v[1]['row'] === null && !str_contains((string) json_encode($v), '5678'), '동의하지 않은 회원의 값은 주지 않음');
$now += 60; $check($two('2fa-off', TwoStep::code($key, intdiv($now, 30)))[0] === 200 && $two('list')[1]['two'] === false && $two('list')[1]['log'][0]['do'] === '2fa-off', '숫자로 끄고 기록이 남음');
$key = $two('2fa-start')[1]['key']; $two('2fa', TwoStep::code($key, intdiv($now, 30))); $now += 13 * 3600; (new Admins($cfg, $http))->dropTwoStep('minsu', $now); $check($two('list')[0] === 200, '서버 PC에서 끄기');
file_put_contents("$dir/admins.json", '{broken'); $check($run('me')[0] === 503, '파일이 손상되면 멈춤');

foreach ([...glob("$dir/rate/*"), ...array_filter(glob("$dir/*"), 'is_file')] as $f) unlink($f);
rmdir("$dir/rate"); rmdir($dir);
echo "admins: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
