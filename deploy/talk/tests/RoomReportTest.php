<?php
declare(strict_types=1);
// php deploy/talk/tests/RoomReportTest.php (DB·서버 필요 없음)
require __DIR__ . '/../talk-api/RoomReport.php';
$pass = 0; $fail = 0;
$check = function (bool $ok, string $n) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$root = sys_get_temp_dir() . '/talk-report-' . bin2hex(random_bytes(4));
$cfg = ['synapse' => 'http://127.0.0.1:18008', 'adminToken' => 'admin-test-token', 'origin' => 'https://talk.test', 'rateDir' => "$root/rate", 'talkAdmin' => ['dir' => "$root/admin"]];
$listed = true; $put = [];
$http = function (string $m, string $url, string $tok, ?array $d) use (&$listed, &$put) {
    if (str_ends_with($url, '/whoami')) return str_starts_with($tok, 'user-token-') ? [200, ['user_id' => '@' . substr($tok, 11) . ':talk.test']] : [401, null];
    if (str_contains($url, '/directory/list/room/')) { if ($m === 'PUT') { $put[] = [$tok, $d]; $listed = false; return [200, []]; } return [200, ['visibility' => $listed ? 'public' : 'private']]; }
    return [200, ['name' => "나쁜\x00 모임"]];
};
$r = new RoomReport($cfg, $http);
$say = fn (string $who, array $b = [], array $h = []) => $r->handle('POST', $h + ['origin' => 'https://talk.test', 'authorization' => "Bearer user-token-$who"], json_encode($b + ['roomId' => '!bad:talk.test', 'reason' => 'scam']), "ip-$who");
$check($r->handle('GET', [], '')[0] === 405, 'GET 거절');
$check($say('a', [], ['origin' => 'https://evil.test'])[0] === 403 && $say('a', [], ['authorization' => 'Bearer wrong-token-1'])[0] === 401, '다른 Origin, 틀린 토큰');
foreach ([['roomId' => '../x'], ['roomId' => "!a:b\n"], ['reason' => '<b>'], ['reason' => null]] as $bad) $check($say('a', $bad)[0] === 422, '틀린 값');
$check($say('a') === [200, ['hidden' => false]] && $say('a') === [200, ['hidden' => false]] && $say('b') === [200, ['hidden' => false]] && $put === [], '같은 사람은 한 번만 센다');
$check($say('c') === [200, ['hidden' => true]] && $put === [['admin-test-token', ['visibility' => 'private']]], '세 사람이면 목록에서 내림');
$check($say('d')[0] === 404, '목록에 없는 모임은 받지 않음');
$listed = true; $check($say('d') === [200, ['hidden' => false]], '다시 올린 모임은 처음부터 센다');
$rows = RoomReport::rows($cfg['talkAdmin']['dir']);
$check(count($rows) === 4 && $rows[0]['reporter'] === '@d:talk.test' && $rows[0]['reason'] === '[scam] 나쁜 모임' && str_contains($rows[1]['reason'], '목록에서 내림'), '관리자 목록');
foreach (['a', 'a', 'a'] as $w) $say($w, ['roomId' => '!o:talk.test']); $check($say('a')[0] === 429, '한 사람 1분에 5번');
foreach (['rate', 'admin'] as $x) { array_map('unlink', glob("$root/$x/*") ?: []); @rmdir("$root/$x"); } @rmdir($root);
echo "room report: $pass passed, $fail failed\n"; exit($fail ? 1 : 0);
