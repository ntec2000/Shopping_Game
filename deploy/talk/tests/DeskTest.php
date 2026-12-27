<?php
declare(strict_types=1);
// php deploy/talk/tests/DeskTest.php (DB·서버 필요 없음, 가짜 Synapse): 총괄 관리자의 공지·정책·가게·회원
require __DIR__ . '/../talk-api/Admins.php';

$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$dir = sys_get_temp_dir() . '/talk-desk-' . bin2hex(random_bytes(4)); mkdir("$dir/ai", 0700, true);
$id = fn (string $n) => "@$n:talk.test"; $now = intdiv(1_800_000_000, 86400) * 86400 + 3 * 3600; // 한국 시간 낮 12시
file_put_contents("$dir/handles.json", json_encode(['nick_a' => ['u' => $id('jiyu'), 'k' => hash('sha256', $id('jiyu')), 'at' => 1], 'minsu' => ['u' => null, 'k' => hash('sha256', $id('minsu')), 'at' => 1], 'boss' => ['u' => null, 'k' => hash('sha256', $id('boss')), 'at' => 1]]));
file_put_contents("$dir/ai/a.json", json_encode(['day' => gmdate('Ymd', $now), 'count' => 4])); file_put_contents("$dir/ai/b.json", json_encode(['day' => '20200101', 'count' => 9]));
$shop = fn (string $r, bool $pub = true) => ['room_id' => $r, 'name' => "가게 $r", 'creator' => $id('jiyu'), 'joined_members' => 4, 'room_type' => 'com.kkakkabatalk.shop', 'public' => $pub, 'encryption' => null];
$rooms = [$shop('!s1:talk.test'), $shop('!s2:talk.test', false), ['room_id' => '!d:talk.test', 'name' => '비밀 이름', 'joined_members' => 2, 'encryption' => 'm.megolm.v1.aes-sha2'], ['room_id' => '!g:talk.test', 'joined_members' => 5], ['room_id' => '!c:talk.test', 'joined_members' => 9, 'room_type' => 'm.space']];
$users = [['name' => $id('jiyu'), 'displayname' => "지유\x00", 'creation_ts' => ($now - 3600) * 1000, 'last_seen_ts' => ($now - 60) * 1000], ['name' => $id('minsu'), 'displayname' => '민수', 'admin' => true, 'creation_ts' => ($now - 86400) * 1000, 'last_seen_ts' => ($now - 60) * 1000], ['name' => $id('boss'), 'displayname' => '', 'creation_ts' => ($now - 30 * 86400) * 1000, 'last_seen_ts' => null]];
$put = []; $down = false;
$http = function (string $m, string $url, string $tok, ?array $data = null) use (&$put, &$down, &$rooms, $users, $id) {
    if (str_ends_with($url, '/whoami')) return str_starts_with($tok, 'token-of-') ? [200, ['user_id' => $id(substr($tok, 9))]] : [200, ['user_id' => $id('system')]];
    if ($tok !== 'admin-token-xyz') return [403, null];
    if ($down) return [500, null];
    if ($m === 'PUT') { $put[] = [$url, $data]; return [200, $data]; }
    if (str_contains($url, '/v1/rooms?')) return [200, ['rooms' => $rooms, 'total_rooms' => count($rooms)]];
    if (str_contains($url, '/v1/rooms/')) { foreach ($rooms as $r) if ($r['room_id'] === rawurldecode(basename($url))) return [200, $r]; return [404, null]; }
    if (str_contains($url, '/event_reports')) return [200, ['event_reports' => [['received_ts' => 1_700_000_000_000, 'room_id' => '!g:talk.test', 'event_id' => '$e', 'user_id' => $id('minsu'), 'sender' => $id('jiyu'), 'reason' => '도배']]]];
    if (str_contains($url, '/v2/users/')) { foreach ($users as $u) if ($u['name'] === rawurldecode(basename($url))) return [200, ['creation_ts' => intdiv($u['creation_ts'], 1000)] + $u]; return [404, null]; }
    if (str_contains($url, '/v2/users?')) { $l = $users; if (str_contains($url, 'name=min')) $l = [$users[1]]; return [200, ['users' => $l, 'total' => count($l)]]; }
    return [200, []];
};
$cfg = ['synapse' => 'http://127.0.0.1:18008', 'origin' => 'https://talk.test', 'serverName' => 'talk.test', 'dir' => $dir, 'adminToken' => 'admin-token-xyz', 'ai' => ['dir' => "$dir/ai"], 'talkAdmin' => ['dir' => "$dir/ta"]];
$ip = 0; $run = function (string $do, array $q = [], string $who = 'boss', array $more = []) use ($cfg, $http, $now, &$ip) { return (new Admins($more + $cfg, $http))->handle('POST', ['origin' => 'https://talk.test', 'authorization' => "Bearer token-of-$who"], json_encode(['do' => $do] + $q, JSON_UNESCAPED_UNICODE), '10.0.0.1', $now + 60 * intdiv($ip++, 20)); };
(new Admins($cfg, $http))->setOwner('boss', $now); $run('add', ['user' => $id('minsu')]);
$plan = ['ai' => true, 'review' => false, 'fee' => [], 'words' => []];

foreach (['members', 'rooms', 'report', 'shop', 'notice', 'notice-del', 'policy', 'square', 'widgets'] as $d) $check($run($d, $plan, 'jiyu')[0] === 403, "보통 회원은 $d 못 함");
$r = $run('status', [], 'minsu')[1];
$check($r['week'] === [0, 0, 0, 0, 0, 1, 1] && $r['today'] === 2 && $r['aiToday'] === 4, '최근 7일 가입, 오늘 쓴 사람, 오늘 AI 사용');
$check($r['reports'][0]['state'] === 'open' && $run('report', ['key' => $r['reports'][0]['key'], 'state' => 'hold'], 'minsu')[0] === 200 && $run('status')[1]['reports'][0]['state'] === 'hold', '신고를 보류로 바꾸고 남김');
$check($run('report', ['key' => '../x', 'state' => 'done'])[0] === 422 && $run('report', ['key' => str_repeat('a', 16), 'state' => 'x'])[0] === 422, '틀린 신고 상태 거절');
$r = $run('rooms')[1];
$check($r['count'] === ['one' => 1, 'group' => 1, 'club' => 1, 'shop' => 2] && $r['locked'] === 1 && array_column($r['shops'], 'room') === ['!s1:talk.test'] && !str_contains(json_encode($r, JSON_UNESCAPED_UNICODE), '비밀 이름'), '방은 종류와 수만, 공개 가게만 이름을 줌');
$r = $run('members')[1];
$check($r['total'] === 3 && $r['users'][0]['name'] === '지유' && $r['users'][2]['role'] === 'owner' && array_column($r['users'], 'role') === [null, 'admin', 'owner'], '회원 목록');
$run('remove', ['user' => $id('minsu')]); $check($run('members')[1]['users'][1]['role'] === 'server', '톡 서버의 관리용 계정은 따로 표시'); $run('add', ['user' => $id('minsu')]);
$check(array_column($run('members', ['q' => 'min'])[1]['users'], 'user') === [$id('minsu')] && array_column($run('members', ['q' => '@Nick_A'])[1]['users'], 'user') === [$id('jiyu')], '이름과 새 아이디로 찾기');
$check($run('members', ['from' => -1])[0] === 422 && $run('members', ['q' => ['x']])[0] === 422, '틀린 찾기 거절');
$run('suspend', ['user' => $id('jiyu')]); $r = $run('members', ['only' => 'stopped'])[1];
$check(array_column($r['users'], 'user') === [$id('jiyu')] && $r['users'][0]['stopped'] && $r['users'][0]['at'] === ($now - 3600) * 1000, '정지한 사람만 보기');
$run('lift', ['user' => $id('jiyu')]); $check($run('members', ['only' => 'stopped'])[1]['total'] === 0, '정지를 풀면 빠짐');

$check($run('notice', ['title' => '점검 안내', 'body' => "첫 줄\n둘째\x07 줄", 'to' => 'all'], 'minsu')[0] === 200 && $run('notice', ['title' => '가게 안내', 'body' => '본문', 'to' => 'shop'])[0] === 200, '공지 쓰기');
foreach ([['title' => '', 'body' => 'x', 'to' => 'all'], ['title' => str_repeat('가', 61), 'body' => 'x', 'to' => 'all'], ['title' => 'x', 'body' => str_repeat('가', 601), 'to' => 'all'], ['title' => 'x', 'body' => 'x', 'to' => 'me'], ['title' => '  ', 'body' => 'x', 'to' => 'all']] as $q) $check($run('notice', $q)[0] === 422, '틀린 공지 거절');
$check($run('notice', ['title' => str_repeat('가', 60), 'body' => str_repeat('가', 600), 'to' => 'all'])[0] === 200, '가장 긴 공지');
$open = json_decode(json_encode(Desk::open($dir)), true);
$check(array_column($open['notices'], 'title')[1] === '가게 안내' && $open['notices'][2]['body'] === "첫 줄\n둘째 줄" && !str_contains(json_encode($open), 'minsu') && array_keys($open) === ['ai', 'support', 'company', 'signup', 'talkOnly', 'square', 'widgets', 'fee', 'words', 'notices', 'shops'], '누구나 보는 곳에는 공지와 정책만');
$news = $run('notice', ['title' => '새 기능', 'body' => '본문', 'to' => 'all', 'kind' => 'news', 'img' => 'mxc://talk.test/abc_1', 'link' => '#/me']); $first = Desk::open($dir)['notices'][0];
$check($news === [200, ['id' => $first['id']]] && $first['img'] === 'mxc://talk.test/abc_1' && $first['link'] === '#/me' && $first['kind'] === 'news', '업데이트 소식: 그림과 이어질 곳');
foreach ([['img' => 'https://evil.test/a.png'], ['link' => 'javascript:alert(1)'], ['link' => 'http://a.test/'], ['link' => 'https://a.test@evil/'], ['kind' => 'x'], ['kind' => 'ad', 'to' => 'shop']] as $q) $check($run('notice', $q + ['title' => 'x', 'body' => 'x', 'to' => 'all'])[0] === 422, '틀린 소식 거절');
$ad = $run('notice', ['title' => '할인', 'body' => '본문', 'to' => 'all', 'kind' => 'ad'])[1]['id']; $check(Desk::open($dir)['notices'][0]['title'] === '(광고) 할인', '광고는 제목에 표시');
$told = []; $data = ['jiyu' => ['com.kkakkabatalk.consent' => ['age14' => true, 'ads' => 5]], 'minsu' => ['com.kkakkabatalk.consent' => ['age14' => true, 'ads' => 0]], 'boss' => ['com.kkakkabatalk.news' => ['mute' => true], 'com.kkakkabatalk.consent' => ['age14' => true, 'ads' => 5]]];
$http2 = function (string $m, string $url, string $tok, ?array $b = null) use ($http, $data) {
    if (preg_match('#/v1/users/([^/]+)/(pushers|accountdata)$#', $url, $u)) { $n = substr(rawurldecode($u[1]), 1, -10); return $u[2] === 'pushers' ? [200, ['pushers' => [['app_id' => Push::APP, 'pushkey' => $n, 'data' => ['endpoint' => 'x', 'text' => 'old']]]]] : [200, ['account_data' => ['global' => $data[$n]]]]; }
    return $http($m, $url, $tok, $b);
};
$tell = function (array $l) use (&$told) { $told[] = $l[0]['pushkey'] . ' ' . $l[0]['data']['text']; };
$push = fn (int $id, int $at, string $who = 'boss', array $more = ['push' => ['dir' => 'x', 'url' => 'y']]) => (new Admins($more + $cfg, $http2, $tell))->handle('POST', ['origin' => 'https://talk.test', 'authorization' => "Bearer token-of-$who"], json_encode(['do' => 'notice-push', 'id' => $id]), '10.0.0.7', $at);
$check($push($news[1]['id'], $now, 'jiyu')[0] === 403 && $push($news[1]['id'], $now, 'boss', [])[0] === 503 && $told === [], '소식 알림은 관리자만, 알림 설정이 있어야');
$check($push($news[1]['id'], $now)[1] === ['done' => true, 'sent' => 2, 'at' => 3, 'total' => 3] && $told === ['jiyu 까까바톡 소식: 새 기능', 'minsu 까까바톡 소식: 새 기능'], '소식 알림을 끈 회원은 빼고 보냄');
$check($push($news[1]['id'], $now)[1] === ['done' => true, 'sent' => 0] && count($told) === 2, '두 번 눌러도 다시 보내지 않음');
$told = []; $check($push($ad, $now + 10 * 3600)[1]['code'] === 'NIGHT' && $told === [] && $push($ad, $now)[1]['sent'] === 1 && $told[0] === 'jiyu (광고) 까까바톡: 할인 / 수신거부: 소식 > 광고 그만 받기', '광고는 밤에 보내지 않고 동의한 회원에게만');
$check(!str_contains(json_encode(Desk::open($dir)), 'pushed'), '보낸 기록은 밖에 보이지 않음');
$run('notice-del', ['id' => $ad]); $run('notice-del', ['id' => $news[1]['id']]);
$check($run('notice-del', ['id' => $open['notices'][0]['id']])[0] === 200 && $run('notice-del', ['id' => $open['notices'][0]['id']])[0] === 404 && count(Desk::open($dir)['notices']) === 2, '공지 지우기');
$check($run('widgets', ['plan' => ['home' => ['clock', 'weather', 'clock'], 'off' => ['ad']]])[0] === 200 && (array) Desk::open($dir)['widgets'] === ['home' => ['clock', 'weather'], 'friends' => [], 'me' => [], 'off' => ['ad']], '위젯: 관리자가 정한 차례를 누구나 봄');
foreach ([null, ['home' => 'clock'], ['home' => ['<b>']], ['home' => array_fill(0, 41, 'clock')], ['home' => ['x' => 'clock']]] as $w) $check($run('widgets', ['plan' => $w])[0] === 422, '위젯: 틀린 값 거절');
$check($run('square', ['room' => 'not a room'])[0] === 422 && Desk::open($dir)['square'] === '', '공개 게시판: 틀린 방 id는 받지 않음');
$check($run('square', ['room' => "!abc:kkakkabatalk.com\n"])[0] === 422, '공개 게시판: 줄바꿈 붙은 방 id도 받지 않음');
$check($run('square', ['room' => '!abcDEF123:kkakkabatalk.com'])[0] === 200 && Desk::open($dir)['square'] === '!abcDEF123:kkakkabatalk.com', '공개 게시판: 관리자가 알린 방을 누구나 봄');

$check(Desk::open($dir)['support'] === null && array_key_exists('support', $run('status')[1]['policy']) && $run('support', ['user' => $id('minsu')], 'minsu')[1]['code'] === 'OWNER_ONLY', '상담 톡: 처음에는 꺼져 있고 총관리자만 켬');
foreach ([['user' => $id('jiyu')], [], ['user' => $id('minsu'), 'days' => 0], ['user' => $id('minsu'), 'days' => 366], ['user' => $id('minsu'), 'days' => '9'], ['user' => $id('minsu'), 'hours' => str_repeat('가', 41)]] as $q) $check($run('support', $q)[0] === 422, '상담 톡: 틀린 값 거절');
$check($run('support', ['user' => $id('minsu'), 'hours' => '평일 10:00~18:00', 'days' => 90])[0] === 200 && Desk::open($dir)['support'] === ['user' => $id('minsu'), 'days' => 90, 'hours' => '평일 10:00~18:00'], '상담 톡: 켜기');
$check($run('support', ['user' => ''])[0] === 200 && Desk::open($dir)['support'] === null, '상담 톡: 끄기');
$run('support', ['user' => $id('minsu')]); $run('remove', ['user' => $id('minsu')]); $check(Desk::open($dir)['support'] === null, '상담 톡: 해제한 관리자는 상담 계정도 아님'); $run('add', ['user' => $id('minsu')]);

$co = ['name' => '(주)시험', 'ceo' => '홍길동', 'address' => '서울시 어딘가 1', 'bizNo' => '123-45-67891', 'mailOrderNo' => '', 'phone' => '02-1234-5678', 'email' => 'help@talk.test', 'officer' => '', 'host' => ''];
foreach (['company', 'signup', 'limits'] as $d) $check($run($d, ['v' => []], 'minsu')[1]['code'] === 'OWNER_ONLY', "$d: 총관리자만");
$check(Desk::open($dir)['company'] === null && $run('company', ['v' => $co])[0] === 200 && Desk::open($dir)['company'] === $co, '회사 정보: 정하면 누구나 봄');
$check($run('company', ['v' => ['phone' => ''] + $co])[0] === 200 && Desk::open($dir)['company']['phone'] === '' && $run('list')[1]['log'][0]['what'] === 'phone', '회사 정보: 전화번호는 비울 수 있고, 바꾼 칸 이름만 기록');
foreach ([null, ['name' => ''] + $co, ['bizNo' => '123-45-67890'] + $co, ['bizNo' => '1234567891'] + $co, ['phone' => '전화 주세요'] + $co, ['phone' => '02-12'] + $co, ['email' => 'x'] + $co, ['name' => ['x']] + $co, ['x' => '1'] + $co, ['address' => str_repeat('가', 121)] + $co] as $v) $check($run('company', ['v' => $v])[0] === 422, '회사 정보: 틀린 값 거절');
$check(Desk::bizNo('320-88-03933') && !Desk::bizNo("320-88-03933\n"), '사업자등록번호 검증 숫자');
$check(Desk::open($dir)['signup'] === Desk::SIGNUP && $run('signup', ['v' => ['name' => 'need', 'phone' => 'ask', 'birth' => 'off', 'addr' => 'off']])[0] === 200 && Desk::open($dir)['signup']['phone'] === 'ask', '가입 항목: 처음 값과 바꾸기');
foreach ([null, ['name' => 'need'], ['name' => 'x'] + Desk::SIGNUP, ['addr' => 'need'] + Desk::SIGNUP, ['ssn' => 'need'] + Desk::SIGNUP] as $v) $check($run('signup', ['v' => $v])[0] === 422, '가입 항목: 틀린 값 거절');
$ai = ['ai' => ['dir' => "$dir/ai", 'perMinute' => 7, 'cloud' => ['perDay' => 300]]];
$check($run('status', [], 'boss', $ai)[1]['policy']['limits'] === ['aiMinute' => 7, 'aiDay' => 100, 'cloudDay' => 300] && $run('limits', ['v' => ['aiMinute' => 9, 'aiDay' => 50]])[0] === 200 && $run('status', [], 'boss', $ai)[1]['policy']['limits'] === ['aiMinute' => 9, 'aiDay' => 50, 'cloudDay' => 300], 'AI 한도: 설정 파일보다 관리자가 정한 값이 먼저');
$check(Desk::aiCfg($ai['ai'], ['aiMinute' => 9, 'cloudDay' => 5]) === ['dir' => "$dir/ai", 'perMinute' => 9, 'cloud' => ['perDay' => 5]] && !isset(Desk::aiCfg([], ['cloudDay' => 5])['cloud']), 'AI 한도: 바깥 AI를 새로 켜지는 않음');
foreach ([['aiDay' => 0], ['aiDay' => '5'], ['aiMinute' => 61], ['x' => 1]] as $v) $check($run('limits', ['v' => $v])[0] === 422, 'AI 한도: 틀린 값 거절');

$check($run('policy', $plan, 'minsu')[1]['code'] === 'OWNER_ONLY', '정책은 총관리자만');
foreach ([['ai' => 1], ['fee' => ['market' => 30.1]], ['fee' => ['market' => -1]], ['fee' => ['gift' => 1.25]], ['fee' => ['gift' => '5']], ['words' => ['trip' => array_fill(0, 9, 'x')]], ['words' => ['trip' => [str_repeat('가', 13)]]], ['words' => ['trip' => ['']]]] as $q) $check($run('policy', $q + $plan)[0] === 422, '틀린 정책 거절');
$check($run('policy', ['ai' => false, 'fee' => ['market' => 5, 'delivery' => 8.5, 'x' => 3], 'words' => ['quote' => ['이사', '이사', '청소']]] + $plan)[0] === 200 && Desk::read($dir)['ai'] === false && Desk::read($dir)['fee'] == ['market' => 5.0, 'delivery' => 8.5] && Desk::read($dir)['words'] === ['quote' => ['이사', '청소']], '정책 저장');
$check($run('policy', ['review' => true] + $plan)[0] === 200 && Desk::read($dir)['shops'] === ['!s1:talk.test' => 'ok'], '심사를 켜도 이미 열린 가게는 그대로');
$rooms[] = $shop('!s3:talk.test'); $check($run('status')[1]['shopsWaiting'] === 1 && array_column($run('rooms')[1]['shops'], 'state', 'room') === ['!s1:talk.test' => 'ok', '!s3:talk.test' => 'wait'], '새 가게는 심사를 기다림');
$put = []; $check($run('shop', ['room' => '!s3:talk.test', 'state' => 'ok'])[0] === 200 && $put[0][1] === ['visibility' => 'public'] && $run('shop', ['room' => '!s1:talk.test', 'state' => 'hold'], 'minsu')[0] === 200 && $put[1][1] === ['visibility' => 'private'], '가게 승인과 보류');
$o = Desk::open($dir)['shops']; $check($o === ['review' => true, 'hold' => ['!s1:talk.test'], 'ok' => ['!s3:talk.test']], '앱이 받는 가게 상태');
$check($run('shop', ['room' => '!g:talk.test', 'state' => 'hold'])[0] === 404 && $run('shop', ['room' => '!s1/../x', 'state' => 'hold'])[0] === 422 && count($put) === 2, '가게가 아닌 방은 건드리지 않음');
$log = $run('list')[1]['log']; $check($log[0]['do'] === 'shop-hold' && $log[0]['what'] === '가게 !s1:talk.test' && $log[0]['by'] === $id('minsu'), '누가 무엇을 했는지 남음');
$check($run('members', [], 'boss', ['adminToken' => ''])[0] === 503 && $run('shop', ['room' => '!s1:talk.test', 'state' => 'ok'], 'boss', ['adminToken' => ''])[0] !== 200, '관리자 토큰이 없으면 꺼짐');
$down = true; $check($run('members')[0] === 502 && $run('rooms')[0] === 502 && $run('status')[1]['week'] === null, '톡 서버가 답하지 않으면 0으로 속이지 않음'); $down = false;
file_put_contents("$dir/desk.json", '{broken'); $check($run('notice', ['title' => 'x', 'body' => 'x', 'to' => 'all'])[0] === 503 && file_get_contents("$dir/desk.json") === '{broken', '파일이 손상되면 덮어쓰지 않고 멈춤');

$it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST);
foreach ($it as $f) { if ($f->isDir()) rmdir($f->getPathname()); else unlink($f->getPathname()); } rmdir($dir);
echo "desk: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
