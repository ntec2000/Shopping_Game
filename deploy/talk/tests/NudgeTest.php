<?php
declare(strict_types=1);
// php deploy/talk/tests/NudgeTest.php (가짜 Synapse)
require __DIR__ . '/../talk-api/Admins.php';
$fail = 0; $pass = 0; $check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$id = fn (string $n) => "@$n:talk.test"; $dir = sys_get_temp_dir() . '/talk-nudge-' . bin2hex(random_bytes(4)); mkdir($dir, 0700, true);
file_put_contents("$dir/handles.json", json_encode(['boss' => ['u' => null, 'k' => hash('sha256', $id('boss'))], 'set1' => ['u' => $id('kakao_2'), 'k' => 'x']]));
file_put_contents("$dir/admins.json", json_encode(['owner' => $id('boss'), 'admins' => [$id('sub') => ['at' => 1]], 'log' => []]));
$h = ['set1' => ['u' => $id('kakao_2')]];
$check(Nudge::lacks($id('kakao_1'), 'kakao_1', $h) === ['id', 'name'] && Nudge::lacks($id('kakao_2'), '김하나', $h) === [] && Nudge::lacks($id('naver_3'), '박둘', $h) === ['id'], '간편 로그인 아이디');
$check(Nudge::lacks($id('jiyu'), '', $h) === ['name'] && Nudge::lacks($id('jiyu'), ' Jiyu ', $h) === ['name'] && Nudge::lacks($id('jiyu'), '지유', $h) === [], '이름 없음');
$check(mb_strlen(Nudge::text(['id', 'name'])) <= 100 && Nudge::day(gmmktime(0, 0, 0, 1, 2, 2027)) && !Nudge::day(gmmktime(12, 0, 0, 1, 2, 2027)) && !Nudge::day(gmmktime(23, 59, 0, 1, 2, 2027)), '낮에만 (KST 9시~21시)');
$users = [['name' => $id('kakao_1'), 'displayname' => 'kakao_1'], ['name' => $id('kakao_2'), 'displayname' => '김하나'], ['name' => $id('naver_3'), 'displayname' => '박둘'], ['name' => $id('system'), 'displayname' => '', 'admin' => true]]; $out = [];
$http = function (string $m, string $url, string $tok) use ($users, $id) {
    if (str_ends_with($url, '/whoami')) return [200, ['user_id' => $id(substr($tok, 9))]];
    if (str_contains($url, '/pushers')) return [200, ['pushers' => str_contains(rawurldecode($url), 'kakao_1') ? [['app_id' => 'a', 'pushkey' => 'k', 'data' => ['endpoint' => 'e']]] : []]];
    if (str_contains($url, '/v2/users?')) return [200, ['total' => count($users), 'users' => $users]];
    if (str_contains($url, '/v2/users/')) { foreach ($users as $u) if (rawurldecode(basename($url)) === $u['name']) return [200, $u]; return [404, null]; }
    return [404, null];
};
$cfg = ['synapse' => 'http://127.0.0.1:18008', 'origin' => 'https://talk.test', 'serverName' => 'talk.test', 'dir' => $dir, 'adminToken' => 'admin-token-xyz', 'push' => ['dir' => $dir]];
$noon = gmmktime(3, 0, 0, 1, 2, 2027); $now = $noon; $a = new Admins($cfg, $http, function (array $to) use (&$out, &$down) { if ($down) return $down; $out[] = $to; });
$run = function (string $do, array $q = [], string $who = 'boss') use ($a, &$now) { return $a->handle('POST', ['origin' => 'https://talk.test', 'authorization' => "Bearer token-of-$who"], json_encode(['do' => $do] + $q), '127.0.0.1', $now); };
$check(array_column($run('members', ['only' => 'id'])[1]['users'], 'user') === [$id('kakao_1'), $id('naver_3')] && array_column($run('members', ['only' => 'name'])[1]['users'], 'user') === [$id('kakao_1')], '정하지 않은 회원만 보기');
$down = [200, ['rejected' => ['k']]]; $check($run('nudge', ['user' => $id('kakao_1')])[1]['code'] === 'NO_DEVICE', '모든 기기가 알림을 끈 회원은 보냈다고 하지 않음');
$down = [502, []]; $check($run('nudge', ['user' => $id('kakao_1')])[0] === 502 && $run('nudge-all')[1]['fail'] === 1, '알림 서버가 막히면 보냈다고 하지 않음'); $down = null; // 바로 다시 보낼 수 있다
$check($run('nudge', ['user' => $id('kakao_1')], 'sub')[0] === 200 && count($out) === 1 && str_contains($out[0][0]['data']['text'], '아이디와 이름') && $out[0][0]['data']['endpoint'] === 'e', '한 명에게 보내기');
$check($run('nudge', ['user' => $id('kakao_1')])[1]['code'] === 'TOO_SOON' && $run('nudge', ['user' => $id('kakao_2')])[1]['code'] === 'ALREADY' && $run('nudge', ['user' => $id('naver_3')])[1]['code'] === 'NO_DEVICE' && $run('nudge', ['user' => $id('kakao_1')], 'jiyu')[0] === 403, '또 보내기, 이미 정함, 알림 꺼짐, 보통 회원');
$check($run('nudge-set', ['auto' => true, 'days' => 7], 'sub')[0] === 403 && $run('nudge-set', ['auto' => true, 'days' => 1])[0] === 422 && str_contains($a->autoNudge($now), '꺼져') && $run('nudge-set', ['auto' => true, 'days' => 7])[0] === 200 && $run('list')[1]['nudge'] === ['auto' => true, 'days' => 7], '자동 알림은 총관리자만, 7일 이상');
$check($a->autoNudge($now) === '보낸 수 0' && $a->autoNudge($now + 8 * 86400) === '보낸 수 1' && count($out) === 2, '정한 날이 지나야 다시');
$now = $noon + 40 * 86400; $r = $run('nudge-all')[1]; $check($r['done'] && $r['sent'] === 1 && $r['none'] === 1 && $run('nudge-all', [], 'sub')[0] === 403, '모두에게');
$now = $noon + 12 * 3600; $check($run('nudge', ['user' => $id('kakao_1')])[1]['code'] === 'NIGHT', '밤에는 보내지 않음');
array_map('unlink', array_filter(glob("$dir/*") ?: [], 'is_file')); echo "nudge: $pass passed, $fail failed\n"; exit($fail ? 1 : 0);
