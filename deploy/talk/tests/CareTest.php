<?php
declare(strict_types=1);
// php deploy/talk/tests/CareTest.php (DB·서버 필요 없음, 가짜 Synapse): 도움 요청, 가게 실적, 답장 조언 횟수
require __DIR__ . '/../talk-api/Admins.php';

$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$dir = sys_get_temp_dir() . '/talk-care-' . bin2hex(random_bytes(4)); mkdir($dir, 0700, true);
$id = fn (string $n) => "@$n:talk.test"; $now = intdiv(1_800_000_000, 86400) * 86400 + 3 * 3600; $month = gmdate('Ym', $now + 32400);
$down = false;
$http = function (string $m, string $url, string $tok, ?array $data = null) use ($id, &$down) {
    if (str_ends_with($url, '/whoami')) return str_starts_with($tok, 'token-of-') ? [200, ['user_id' => $id(substr($tok, 9))]] : [401, null];
    if ($tok !== 'admin-token-xyz') return [403, null];
    if ($down) return [0, null];
    if (str_contains($url, '/v1/rooms/')) return match (rawurldecode(basename($url))) { '!s1:talk.test' => [200, ['room_id' => '!s1:talk.test', 'name' => '반찬', 'creator' => $id('jiyu'), 'room_type' => 'com.kkakkabatalk.shop']], '!g:talk.test' => [200, ['creator' => $id('jiyu')]], default => [404, null] };
    if (str_contains($url, '/v2/users/')) return [200, ['name' => rawurldecode(basename($url))]];
    return [200, ['users' => [], 'rooms' => [], 'event_reports' => []]];
};
$cfg = ['synapse' => 'http://127.0.0.1:18008', 'origin' => 'https://talk.test', 'serverName' => 'talk.test', 'dir' => $dir, 'adminToken' => 'admin-token-xyz', 'talkAdmin' => ['dir' => "$dir/ta"]];
$n = 0; $head = fn (string $who) => ['origin' => 'https://talk.test', 'authorization' => "Bearer token-of-$who"];
$care = function (string $do, array $q = [], string $who = 'hana', ?int $at = null) use ($cfg, $http, $now, &$n, $head) { return (new Care($cfg, $http))->handle('POST', $head($who), json_encode(['do' => $do] + $q, JSON_UNESCAPED_UNICODE), '10.0.0.1', $at ?? $now + 60 * $n++); };
$adm = function (string $do, array $q = [], string $who = 'boss') use ($cfg, $http, $now, &$n, $head) { return (new Admins($cfg, $http))->handle('POST', $head($who), json_encode(['do' => $do] + $q, JSON_UNESCAPED_UNICODE), '10.0.0.2', $now + 60 * $n++); };
(new Admins($cfg, $http))->setOwner('boss', $now);

$check((new Care($cfg, $http))->handle('POST', ['origin' => 'https://evil.test'] + $head('hana'), '{"do":"mine"}', 'x', $now)[0] === 403 && (new Care($cfg, $http))->handle('POST', ['origin' => 'https://talk.test'], '{"do":"mine"}', 'x', $now)[0] === 401 && (new Care($cfg, $http))->handle('GET', $head('hana'), '', 'x', $now)[0] === 405, '다른 사이트, 로그인 안 함, GET 거절');
$order = ['shop' => '반찬', 'title' => '김치', 'price' => 5000, 'state' => '배달 완료', 'addr' => '독산로 1', 'phone' => '010'];
$check($care('help', ['kind' => 'order', 'text' => "상한 음식이\x07 왔어요", 'order' => $order])[0] === 200, '도움 요청');
$h = $adm('helps')[1]['helps'][0];
$check($h['user'] === $id('hana') && $h['text'] === '상한 음식이 왔어요' && array_keys($h['order']) === ['shop', 'title', 'price', 'state'] && !str_contains(json_encode($h, JSON_UNESCAPED_UNICODE), '독산로'), '주소와 전화번호는 받지 않음');
foreach ([['kind' => 'x', 'text' => '다섯 글자 넘음'], ['kind' => 'other', 'text' => '짧음'], ['kind' => 'other', 'text' => '가나     '], ['kind' => 'other', 'text' => str_repeat('가', 501)], ['kind' => 'other', 'text' => '다섯 글자 넘음', 'order' => ['price' => -1] + $order], ['kind' => 'other', 'text' => '다섯 글자 넘음', 'order' => 'x']] as $q) $check($care('help', $q)[0] === 422, '틀린 요청 거절');
$check($adm('helps', [], 'hana')[0] === 403 && $adm('sales', [], 'hana')[0] === 403 && $adm('help', ['id' => 1, 'state' => 'done', 'say' => 'x'], 'hana')[0] === 403, '보통 회원은 다른 사람의 요청을 못 봄');
$check($care('mine', [], 'minsu')[1]['helps'] === [] && count($care('mine')[1]['helps']) === 1 && !isset($care('mine')[1]['helps'][0]['user']), '내 요청만 보임');
$check($adm('status')[1]['helpsWaiting'] === 1, '현황에 기다리는 요청');
$check($adm('help', ['id' => 1, 'state' => 'done', 'say' => ' '])[0] === 422 && $adm('help', ['id' => 99, 'state' => 'done', 'say' => 'x'])[0] === 404 && $adm('help', ['id' => 1, 'state' => 'done', 'say' => '가게에 확인했어요'])[0] === 200, '답하기');
$m = $care('mine')[1]['helps'][0]; $check($m['state'] === 'done' && $m['say'] === '가게에 확인했어요' && is_int($m['done']) && $adm('status')[1]['helpsWaiting'] === 0, '답이 보낸 사람에게 보임');
$log = $adm('list')[1]['log'][0]; $check($log['do'] === 'help-done' && $log['what'] === '#1', '누가 답했는지 남음');
for ($i = 0; $i < 5; $i++) $care('help', ['kind' => 'other', 'text' => "다섯 글자 넘음 $i"], 'minsu');
$check($care('help', ['kind' => 'other', 'text' => '여섯 번째 요청'], 'minsu')[1]['code'] === 'TOO_MANY', '기다리는 요청은 다섯 개까지');
$care('help', ['kind' => 'other', 'text' => '나중에 온 요청'], 'jiyu', $now + 181 * 86400); $check(count($adm('helps')[1]['helps']) === 1, '180일이 지난 요청은 지움');

$rows = ['delivery' => ['n' => 3, 'won' => 30000, 'back' => 5000]]; $good = ['room' => '!s1:talk.test', 'month' => $month, 'rows' => $rows, 'wait' => 2];
$check($care('share', $good, 'hana')[0] === 403 && $care('share', ['room' => '!g:talk.test'] + $good, 'jiyu')[0] === 403 && $adm('sales')[1]['shops'] === [], '내 가게가 아니면 못 보냄');
$check($care('share', $good, 'jiyu')[0] === 200, '가게 실적 보내기'); $s = json_decode(json_encode($adm('sales')[1]), true)['shops'][0];
$check($s['name'] === '반찬' && $s['owner'] === $id('jiyu') && $s['months'][$month] === $rows && $s['wait'] === 2, '관리자가 실적을 봄');
foreach ([['month' => '202001'], ['rows' => ['x' => $rows['delivery']]], ['rows' => ['delivery' => ['n' => 1.5, 'won' => 1, 'back' => 0]]], ['wait' => -1], ['room' => '!s1/../x']] as $q) $check($care('share', $q + $good, 'jiyu')[0] === 422, '틀린 실적 거절');
$down = true; $check($care('share', $good, 'jiyu')[0] === 502, '톡 서버가 답하지 않으면 멈춤'); $down = false;
$check($care('mine', [], 'jiyu')[1]['shared'] === ['!s1:talk.test'] && $care('unshare', ['room' => '!s1:talk.test'], 'hana')[0] === 200 && count($adm('sales')[1]['shops']) === 1, '남의 가게 실적은 못 지움');
$check($care('unshare', ['room' => '!s1:talk.test'], 'jiyu')[0] === 200 && $adm('sales')[1]['shops'] === [], '끄면 서버에서 지움');

$n = 0; foreach (['show', 'show', 'pick'] as $k) $care('tip', ['k' => $k]); $check($care('tip', ['k' => 'x'])[0] === 422, '모르는 횟수 거절');
$check($adm('status')[1]['tips'] === ['show' => 2, 'pick' => 1, 'ai' => 0, 'link' => 0] && !str_contains((string) file_get_contents("$dir/tips.json"), 'hana'), '횟수만 세고 누구인지 남기지 않음');
$check(Care::tips($dir, $now + 8 * 86400)['show'] === 0, '7일이 지난 횟수는 빠짐');

$check($adm('shop', ['room' => '!s1:talk.test', 'state' => 'hold', 'why' => str_repeat('가', 201)])[0] === 422 && $adm('shop', ['room' => '!s1:talk.test', 'state' => 'hold', 'why' => '사업자 정보를 적어 주세요'])[0] === 200, '이유를 적어 보류');
$check((array) $care('mine', [], 'jiyu')[1]['why'] === ['!s1:talk.test' => '사업자 정보를 적어 주세요'] && (array) $care('mine', [], 'hana')[1]['why'] === [] && !str_contains(json_encode(Desk::open($dir), JSON_UNESCAPED_UNICODE), '사업자'), '보류 이유는 그 가게 주인에게만');
$check($adm('shop', ['room' => '!s1:talk.test', 'state' => 'ok'])[0] === 200 && (array) $care('mine', [], 'jiyu')[1]['why'] === [], '풀면 이유도 지움');
file_put_contents("$dir/care.json", '{broken'); $check($care('help', ['kind' => 'other', 'text' => '다섯 글자 넘음'])[0] === 503 && file_get_contents("$dir/care.json") === '{broken', '파일이 손상되면 덮어쓰지 않고 멈춤');

$it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST);
foreach ($it as $f) { if ($f->isDir()) rmdir($f->getPathname()); else unlink($f->getPathname()); } rmdir($dir);
echo "care: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
