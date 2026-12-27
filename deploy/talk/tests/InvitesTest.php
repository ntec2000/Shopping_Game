<?php
declare(strict_types=1);
// php deploy/talk/tests/InvitesTest.php (DB·서버 필요 없음, 가짜 Synapse)
require __DIR__ . '/../talk-api/Invites.php';

$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$dir = sys_get_temp_dir() . '/talk-inv-' . bin2hex(random_bytes(4)); mkdir($dir);
$cfg = ['synapse' => 'http://127.0.0.1:18008', 'adminToken' => 'admin-token-xyz', 'origin' => 'https://talk.test', 'serverName' => 'talk.test', 'dir' => $dir];
$now = 1_800_000_000; $id = fn (string $n) => "@$n:talk.test"; $room = '!pbo:talk.test';
file_put_contents("$dir/admins.json", json_encode(['owner' => $id('boss'), 'admins' => [], 'log' => []]));
$desk = fn (array $x) => file_put_contents("$dir/desk.json", json_encode($x));
$users = ['boss' => [$now - 9999, false], 'old' => [$now - 9999, false], 'new1' => [$now, true], 'new2' => [$now, false], 'bad' => [$now, true], 'chief' => [$now - 9999, false]];
$member = ['boss' => [$room], 'chief' => [$room]]; $canInvite = true; $asAdmin = [];
$http = function (string $m, string $url, string $tok, ?array $d) use (&$users, &$member, &$canInvite, &$asAdmin, $id, $room) {
    $p = rawurldecode(substr($url, strlen('http://127.0.0.1:18008'))); $n = preg_match('/@(\w+):/', $p, $x) ? $x[1] : '';
    if (str_ends_with($p, '/whoami')) return isset($users[$u = substr($tok, 11)]) ? [200, ['user_id' => $id($u)]] : [401, null];
    if (str_contains($p, '/state/m.room.member/')) return in_array($room, $member[$n] ?? [], true) && $tok === "user-token-$n" ? [200, ['membership' => 'join']] : [403, null];
    if (str_ends_with($p, '/invite')) { $by = substr($tok, 9); if (!$canInvite || !in_array($room, $member[$by] ?? [], true)) return [403, null]; $member[$d['user_id'] === '' ? '' : preg_replace('/^@|:.*$/', '', $d['user_id'])][] = $room; return [200, []]; }
    if ($tok !== 'admin-token-xyz') return [403, null];
    $asAdmin[] = "$m $p";
    if (str_contains($p, '/suspend/')) { $users[$n][1] = $d['suspend']; return [200, []]; }
    if (str_ends_with($p, '/joined_rooms')) return [200, ['joined_rooms' => $member[$n] ?? []]];
    if (str_ends_with($p, '/login')) return [200, ['access_token' => "as-token-$n"]];
    if (str_contains($p, '/v2/users?')) return [200, ['users' => array_map(fn ($u) => ['name' => $id($u)], array_keys($users))]];
    return [200, ['name' => $id($n), 'creation_ts' => $users[$n][0], 'suspended' => $users[$n][1]] + ($n === 'old' ? ['displayname' => '오래된 회원'] : [])];
};
$t = $now;
$run = function (string $u, array $q, array $h = [], array $c = []) use (&$t, $cfg, $http) { $t += 61; return (new Invites($c + $cfg, $http))->handle('POST', $h + ['origin' => 'https://talk.test', 'authorization' => "Bearer user-token-$u"], json_encode($q), '10.0.0.1', $t); };

$check((new Invites($cfg, $http))->handle('GET', [], '', '', $now)[0] === 405, 'POST만');
$check($run('old', ['do' => 'enter'], ['origin' => 'https://evil.test'])[0] === 403, '다른 Origin 거절');
$check($run('old', ['do' => 'enter'], ['authorization' => ''])[0] === 401 && $run('nobody', ['do' => 'enter'])[0] === 401, '토큰 확인');
$check($run('old', ['do' => 'enter'], [], ['adminToken' => ''])[0] === 503 && $run('old', ['do' => 'enter'], [], ['synapse' => 'http://10.0.0.5:8008'])[0] === 503 && $asAdmin === [], '설정이 없거나 이 PC 밖이면 아무것도 보내지 않음');

$desk(['inviteOnly' => false]);
$check($run('new1', ['do' => 'enter'])[1] === ['in' => true] && $users['new1'][1] === false, '초대가 필요 없으면 모듈이 멈춘 사람을 풀어 줌');
$desk(['inviteOnly' => true, 'inviteSince' => $now - 100]); $users['new3'] = [$now, true];
$check($run('old', ['do' => 'enter'])[1]['in'] && $run('new1', ['do' => 'enter'])[1]['in'] && $run('boss', ['do' => 'enter'])[1]['in'], '전에 가입한 사람과 관리자는 그대로');
$check($run('new2', ['do' => 'enter'])[1] === ['in' => false] && $users['new2'][1] === true, '모듈이 없어도 새 사람을 멈춤');
$check($run('new3', ['do' => 'enter'])[1] === ['in' => false] && $users['new3'][1] === true, '새 사람은 멈춘 그대로');
// 회원의 연락처 초대: 한 사람용(1명, 7일까지) 코드. 비공개 시험 중에는 운영자가 '친구 초대로 가입'을 켰을 때만 가입까지
$users['new4'] = [$now, true]; $users['new5'] = [$now, true];
foreach ([['max' => 2, 'days' => 7], ['max' => 1, 'days' => 8], ['max' => 1, 'days' => 7, 'room' => $room]] as $b) $check($run('old', ['do' => 'make', 'once' => true] + $b)[0] === 422, '한 사람용 코드는 1명·7일까지 ' . json_encode($b));
[$s1, $o1] = $run('old', ['do' => 'make', 'once' => true, 'max' => 1, 'days' => 7]); $check($s1 === 200 && strlen($o1['code']) === 8, '회원도 한 사람용 코드는 만듦');
$check(($run('new4', ['do' => 'use', 'code' => $o1['code']])[1]['code'] ?? '') === 'NEED_ADMIN_CODE' && $users['new4'][1] === true, '켜기 전에는 회원 코드로 가입 못 함');
$desk(['inviteOnly' => true, 'inviteSince' => $now - 100, 'friendJoin' => true]);
$check($run('new4', ['do' => 'use', 'code' => $o1['code']])[1] === ['from' => $id('old'), 'room' => null, 'name' => '오래된 회원'] && $users['new4'][1] === false, '켜면 회원 코드로 가입되고 멈춤이 풀림, 초대한 분 이름도');
$check($run('new5', ['do' => 'use', 'code' => $o1['code']])[0] === 404, '한 번 쓴 코드는 다시 못 씀');
$users['new6'] = [$now, true]; $desk(['inviteOnly' => true, 'inviteSince' => $now - 100]);
$ob = $run('boss', ['do' => 'make', 'once' => true, 'max' => 1, 'days' => 7])[1]['code'];
$check(($run('new6', ['do' => 'use', 'code' => $ob])[1]['code'] ?? '') === 'NEED_ADMIN_CODE' && $users['new6'][1] === true, '관리자가 만든 연락처 초대도 스위치가 꺼져 있으면 가입 못 함(2단계 인증 없이 가입 코드를 못 만듦)');
$desk(['inviteOnly' => true, 'inviteSince' => $now - 100, 'friendJoin' => true]);
$jo = $run('new4', ['do' => 'joined'])[1]['people'] ?? []; $check(count($jo) === 1 && $jo[0]['id'] === $id('old') && $jo[0]['how'] === 'by' && $jo[0]['name'] === '오래된 회원', '누가 초대했는지 남아 서로 친구가 됨');
$desk(['inviteOnly' => true, 'inviteSince' => $now - 100]);

$check($run('new2', ['do' => 'make', 'max' => 5, 'days' => 7])[0] === 403 && $run('old', ['do' => 'make', 'max' => 5, 'days' => 7])[0] === 403, '가입용 코드는 관리자만');
$check($run('old', ['do' => 'make', 'room' => $room, 'max' => 5, 'days' => 7])[0] === 403, '들어가 있지 않은 방의 코드는 못 만듦');
foreach ([['max' => 0, 'days' => 7], ['max' => 2001, 'days' => 7], ['max' => 5, 'days' => 31], ['max' => '5', 'days' => 7], ['room' => 'x', 'max' => 5, 'days' => 7]] as $b) $check($run('boss', ['do' => 'make'] + $b)[0] === 422, '틀린 값 ' . json_encode($b));
$c = $run('boss', ['do' => 'make', 'room' => $room, 'max' => 2, 'days' => 7])[1]['code']; $g = $run('chief', ['do' => 'make', 'room' => $room, 'max' => 9, 'days' => 7])[1]['code'];
$check(preg_match('/^[A-HJKMNP-Z2-9]{8}$/D', $c) === 1, '코드 모양');
$check($run('new2', ['do' => 'use', 'code' => 'ZZZZ2222'])[0] === 404 && $run('new2', ['do' => 'use', 'code' => ['x']])[0] === 404 && $users['new2'][1], '틀린 코드');
$check($run('new2', ['do' => 'use', 'code' => $g])[1]['code'] === 'NEED_ADMIN_CODE' && $users['new2'][1], '방장의 코드로는 가입할 수 없음');
$check($run('new2', ['do' => 'use', 'code' => strtolower(substr($c, 0, 4) . '-' . substr($c, 4))])[1] === ['from' => $id('boss'), 'room' => $room] && !$users['new2'][1] && in_array($room, $member['new2'], true), '코드로 가입하고 방에 초대됨');
$check($run('new2', ['do' => 'use', 'code' => $c])[0] === 200 && $run('boss', ['do' => 'list'])[1]['codes'][1]['used'] === 1, '같은 사람이 다시 써도 한 번으로 셈');
$check($run('old', ['do' => 'use', 'code' => $g])[1]['room'] === $room && in_array($room, $member['old'], true), '가입한 사람은 방장의 코드로 방에 들어감');
$check($run('new3', ['do' => 'use', 'code' => $c])[0] === 200 && $run('new1', ['do' => 'use', 'code' => $c])[0] === 404, '횟수를 다 쓰면 끝');
$canInvite = false;
$check($run('new1', ['do' => 'use', 'code' => $g])[1] === ['from' => $id('chief'), 'room' => null, 'missed' => true], '부를 권한이 없어졌으면 방에는 못 들어감'); $canInvite = true;

$desk(['inviteOnly' => true, 'inviteSince' => $now - 100, 'stopped' => [$id('bad') => $now]]); $c2 = $run('boss', ['do' => 'make', 'max' => 9, 'days' => 1])[1]['code'];
$check($run('bad', ['do' => 'use', 'code' => $c2])[0] === 403 && $run('bad', ['do' => 'enter'])[1]['in'] && $users['bad'][1] === true, '정지된 사람은 코드로 풀리지 않음');
$check($run('chief', ['do' => 'stop', 'code' => $c2])[0] === 404 && count($run('chief', ['do' => 'list'])[1]['codes']) === 1, '남의 코드는 못 지우고 안 보임');
$check($run('boss', ['do' => 'stop', 'code' => $g])[0] === 200 && $run('new1', ['do' => 'use', 'code' => $g])[0] === 404, '관리자는 모두의 코드를 지움');
// 관리자가 2단계 인증을 켜면 숫자를 맞힌 로그인만 관리자로 본다
$key = TwoStep::start($dir, $id('boss')); $check($run('boss', ['do' => 'make', 'max' => 5, 'days' => 7])[0] === 200, '켜기 전에는 그대로');
TwoStep::check($dir, $id('boss'), 'other-login', TwoStep::code($key, intdiv($t, 30)), $t);
$check($run('boss', ['do' => 'make', 'max' => 5, 'days' => 7])[1]['code'] === 'NEED_CODE' && $run('boss', ['do' => 'make', 'room' => $room, 'max' => 5, 'days' => 7])[1]['code'] === 'NEED_CODE', '숫자를 넣지 않은 로그인은 코드를 못 만듦');
$g2 = $run('chief', ['do' => 'make', 'room' => $room, 'max' => 9, 'days' => 7])[1]['code'];
$check($run('boss', ['do' => 'stop', 'code' => $g2])[0] === 404 && !in_array($g2, array_column($run('boss', ['do' => 'list'])[1]['codes'], 'code'), true), '남의 코드도 안 보임');
$t += 61; $check(TwoStep::check($dir, $id('boss'), 'user-token-boss', TwoStep::code($key, intdiv($t, 30)), $t) === 'ok' && $run('boss', ['do' => 'make', 'max' => 5, 'days' => 7])[0] === 200 && $run('boss', ['do' => 'stop', 'code' => $g2])[0] === 200, '숫자를 맞히면 다시 씀');
$users['late'] = [$now, true]; $t += 86400; $check($run('late', ['do' => 'use', 'code' => $c2])[0] === 404, '날짜가 지난 코드');
// 누가 누구를 초대했는지: 초대한 사람에게는 mine, 들어온 사람에게는 by. 예전 가입은 코드의 해시로 찾는다
$j = fn (string $u) => $run($u, ['do' => 'joined'])[1]['people'];
$check(count(array_filter($j('boss'), fn ($p) => $p['id'] === $id('new2') && $p['how'] === 'mine')) === 1 && $j('new2')[0]['id'] === $id('boss') && $j('new2')[0]['how'] === 'by', '초대한 사람과 들어온 사람이 서로 보임');
$inv = json_decode(file_get_contents("$dir/invites.json"), true); $inv['joins'] = []; $inv['codes']['OLDX2345'] = ['by' => $id('boss'), 'room' => null, 'max' => 5, 'until' => $t + 99999, 'used' => [substr(hash('sha256', $id('chief')), 0, 16) => $now - 5000]]; file_put_contents("$dir/invites.json", json_encode($inv));
$check(in_array($id('chief'), array_column($j('boss'), 'id'), true) && in_array($id('boss'), array_column($j('chief'), 'id'), true), '예전 가입도 코드에 남은 표시로 찾음');
$check(!array_filter($j('boss'), fn ($x) => $x['id'] === $id('boss')) && $run('nobody2', ['do' => 'joined'])[0] === 401, '나는 빼고, 모르는 토큰은 거절');
$same = fn (string $q) => (new Invites($cfg, $http))->handle('POST', ['origin' => 'https://talk.test', 'authorization' => 'Bearer user-token-late'], $q, '10.0.0.9', $t + 600)[0];
for ($i = 0; $i < 5; $i++) $same('{"do":"use","code":"ABCD2345"}');
$check($same('{"do":"use","code":"ABCD2345"}') === 429, '코드 맞히기는 1분 5번까지');
$check(!str_contains((string) file_get_contents("$dir/invites.json"), 'token'), '토큰을 저장하지 않음');

foreach ([...(glob("$dir/rate/*") ?: []), ...(glob("$dir/*.*") ?: [])] as $f) @unlink($f); @rmdir("$dir/rate"); @rmdir($dir);
echo "invites: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
