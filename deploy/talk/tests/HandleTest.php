<?php
declare(strict_types=1);
// php deploy/talk/tests/HandleTest.php (DB·서버 필요 없음, 가짜 Synapse)
require __DIR__ . '/../talk-api/Handle.php';

$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$dir = sys_get_temp_dir() . '/talk-handle-' . bin2hex(random_bytes(4));
$cfg = ['synapse' => 'http://127.0.0.1:18008', 'origin' => 'https://talk.test', 'dir' => $dir]; $profile = null;
$asked = []; $ignore = [];
$http = function (string $m, string $url, string $tok) use (&$profile, &$asked, &$ignore) {
    if (str_ends_with($url, '/accountdata')) return $ignore === null ? [503,null] : [200,['account_data'=>['global'=>['m.ignored_user_list'=>['ignored_users'=>$ignore]],'rooms'=>[]]]];
    if (str_ends_with($url, '/whoami')) return match ($tok) { 'token-of-minsu' => [200, ['user_id' => '@minsu:talk.test']], 'token-of-kakao' => [200, ['user_id' => '@kakao_123:talk.test']], 'token-of-info' => [200, ['user_id' => '@info:talk.test']], 'token-of-other' => [200, ['user_id' => '@other:talk.test']], default => [401, null] };
    if (str_contains($url, '/username_available')) { $asked[] = $tok; return str_ends_with($url, '=somebody') ? [400, ['errcode' => 'M_USER_IN_USE']] : [200, ['available' => true]]; }
    return [$profile ?? (str_ends_with($url, rawurlencode('@minsu:talk.test')) ? 200 : 403), []]; // 같은 방이 없는 사람의 프로필은 403
};
$now = 1_800_000_000; $day = 86400;
$run = function (array $q, string $who = 'minsu', array $hh = [], string $m = 'POST') use ($cfg, $http, &$now) { $now += 60; return (new Handle(isset($q['known']) ? $cfg+['adminToken'=>str_repeat('x',16)] : $cfg, $http))->handle($m, $hh + ['origin' => 'https://talk.test', 'authorization' => "Bearer token-of-$who"], json_encode($q), '10.0.0.1', $now); };

$check($run(['set' => 'starlight'], 'minsu', [], 'GET')[0] === 405, 'POST만');
$check($run(['set' => 'starlight'], 'minsu', ['origin' => 'https://evil.test'])[0] === 403, '다른 Origin 거절');
$check($run(['set' => 'starlight'], 'nobody')[0] === 401 && $run(['set' => 'starlight'], 'minsu', ['authorization' => ''])[0] === 401, '로그인해야 바꿈');
$check($run([])[0] === 400 && $run(['what' => 1])[0] === 400, '모르는 요청 거절');
foreach (['abc', 'Abcd', '1abc', 'ab cd', 'ab-cd', "abcd\n", str_repeat('a', 21), '한글이름', null, ['abcd']] as $bad) $check($run(['set' => $bad])[0] === 422, '모양이 틀린 아이디: ' . json_encode($bad));
foreach (['admin', 'kkakkabatalk', 'my_kkakkaba', 'kakao_999', 'official'] as $bad) $check($run(['set' => $bad])[1]['code'] === 'RESERVED', "막은 아이디: $bad");
$check($run(['set' => 'minsu'], 'kakao')[0] === 409, '남의 원래 아이디는 못 씀');
$adm = fn (string $h) => (new Handle($cfg + ['adminToken' => 'admin-token-xyz'], $http))->handle('POST', ['origin' => 'https://talk.test', 'authorization' => 'Bearer token-of-kakao'], json_encode(['set' => $h]), '10.0.0.3', $now);
$check($adm('somebody')[0] === 409 && $asked === ['admin-token-xyz'], '관리자 토큰이 있으면 톡 서버에 바로 확인');
$profile = 500; $check($run(['set' => 'starlight'])[0] === 502, '겹치는지 확인하지 못하면 바꾸지 않음'); $profile = null;

$check($run(['set' => 'starlight'], 'kakao') === [200, ['handle' => 'starlight']], '아이디 정하기');
$check($run(['set' => 'starlight'])[0] === 409, '남이 쓰는 아이디는 못 씀');
$check($run(['find' => 'starlight'])[1] === ['user' => '@kakao_123:talk.test'], '새 아이디로 찾기');
$check($run(['find' => 'nobody_here'])[0] === 404, '없는 아이디');
$check(json_encode($run(['names' => ['@kakao_123:talk.test', '@minsu:talk.test', 3]])[1]) === '{"names":{"@kakao_123:talk.test":"starlight"}}', '여럿의 아이디 한 번에');
$check($run(['login' => 'starlight'], 'x', ['authorization' => ''])[0] === 404, '간편 로그인 계정의 원래 아이디는 로그인 전에 알려 주지 않음');
$check($run(['free' => 'starlight'], 'x', ['authorization' => ''])[1] === ['free' => false] && $run(['free' => 'moonlight'], 'x', ['authorization' => ''])[1] === ['free' => true], '가입할 때 겹침 확인');
$check($run(['pw' => true], 'x', ['authorization' => ''])[0] === 401, '비밀번호 표시는 로그인해야');
$check($run(['pw' => true], 'kakao') === [200, ['handle' => 'starlight']] && $run(['login' => 'starlight'], 'x', ['authorization' => ''])[0] === 404, '로그인 전에는 비밀번호를 정했어도 원래 아이디를 알려 주지 않음');
$check(Handle::userOf($dir, 'starlight') === '@kakao_123:talk.test' && Handle::userOf($dir, 'nobody_x') === null, '서버 안에서만 원래 아이디로 바꿈');
$check($run(['set' => 'moonlight'], 'kakao')[1]['code'] === 'WAIT', '7일 안에는 다시 못 바꿈');
$now += 8 * $day;
$check($run(['set' => 'moonlight'], 'kakao')[0] === 200 && $run(['find' => 'starlight'])[0] === 404, '7일 뒤 바꾸면 옛 아이디로는 못 찾음');
$check(Handle::userOf($dir, 'moonlight') === '@kakao_123:talk.test' && Handle::userOf($dir, 'starlight') === null, '아이디를 바꾸면 새 아이디로만 로그인');
$check($run(['set' => 'starlight'])[0] === 409, '놓은 아이디는 30일 동안 남이 못 가져감');
$now += 31 * $day;
$check($run(['set' => 'starlight'])[0] === 200, '30일 뒤에는 쓸 수 있음');
$check($run(['login' => 'starlight'], 'x', ['authorization' => ''])[0] === 404 && Handle::userOf($dir, 'starlight') === '@minsu:talk.test', '로그인 전 묻기는 늘 404, 바꾸기는 서버 안에서');
$now += 8 * $day;
$check($run(['set' => 'minsu']) === [200, ['handle' => null]] && $run(['find' => 'starlight'])[0] === 404, '원래 아이디로 되돌리기');
$run([], 'kakao'); $check($run(['find' => 'kakao_123'])[0] === 404, '앱을 연 간편 로그인 회원도 번호로는 찾지 못함');
$check(($run(['find' => 'minsu'])[1] === ['user' => '@minsu:talk.test']) && $run(['free' => 'minsu'], 'x', ['authorization' => ''])[1] === ['free' => false], '앱을 연 사람의 원래 아이디는 맡아 둠');
$check($run(['drop' => true], 'kakao')[0] === 200 && $run(['set' => 'moonlight'])[0] === 409 && $run(['set' => 'moonlight'], 'kakao')[0] === 200, '탈퇴하면 놓고, 비밀번호가 틀려 멈추면 되찾음');
$person = fn (string $n, string $p, string $who = 'minsu') => $run(['person' => ['name' => $n, 'phone' => $p]], $who);
$check($person('홍길동', '010-1234-5678')[0] === 200 && $person('홍길동', '010-1234-5678')[0] === 200, '이름·전화번호 적기, 내 것은 다시 적어도 됨');
foreach (['01012345678', '+82 10-1234-5678', '+82 (0)10 1234 5678', '0082 10 1234 5678'] as $same) $check($person(' 홍 길동', $same, 'kakao')[1]['code'] === 'DUPLICATE', "같은 사람: $same");
$check($person('홍길순', '010-1234-5678', 'kakao')[0] === 200 && $person('홍길동', '010-1234-5679', 'kakao')[0] === 200, '이름이나 번호 하나만 같으면 다른 사람');
$check($person('홍길순', '010-1234-5678')[0] === 200 && $person('홍길동', '010-1234-5678', 'kakao')[0] === 200, '번호를 바꾸면 전에 적은 것은 놓음');
$info = fn (array $v, string $who = 'info') => $run(['person' => $v + ['name' => '가입자', 'phone' => '010-7777-0001', 'birth' => '1990-05-05']], $who);
$check($info([])[0] === 200 && $info([], 'other')[0] === 409, '가입 항목: 이름, 번호, 생년월일을 받고 같은 사람은 막음');
foreach ([['birth' => ''], ['birth' => '1990-02-30'], ['birth' => '2999-01-01'], ['birth' => '19900505'], ['birth' => 1990], ['birth' => null], ['name' => ''], ['phone' => ''], ['phone' => 'abc'], ['name' => ['x']]] as $v) $check($info($v)[1]['code'] === 'BAD_PERSON', '가입 항목: 빠지거나 틀린 값 거절');
$ymd = fn (string $off) => gmdate('Y-m-d', strtotime($off, $now + 32400));
$check($info(['birth' => $ymd('-14 years +1 day')])[1]['code'] === 'UNDER_14' && $info(['birth' => $ymd('-14 years')])[0] === 200, '가입 항목: 만 14세 되는 날부터');
$check(!str_contains(implode('', array_map('file_get_contents', array_filter(glob("$dir/*") ?: [], 'is_file'))), '1990-05-05'), '생년월일은 저장하지 않음');
Desk::edit($dir, fn (array $x) => ['signup' => ['name' => 'need', 'phone' => 'ask', 'birth' => 'off', 'addr' => 'off']] + $x);
$check($info(['phone' => '', 'birth' => ''], 'other')[0] === 200 && $info(['phone' => '12', 'birth' => ''], 'other')[0] === 422 && $info(['name' => ''], 'other')[0] === 422 && $info([], 'other')[0] === 409, '가입 항목: 꼭이 아닌 칸은 비워도 되고, 적었으면 살핌');
$run(['findable' => ['name' => '가입자', 'phone' => '010-7777-0001']], 'info'); $seen = fn () => (array) Phonebook::find($dir, '@third:talk.test', [Phonebook::hash(Person::plain('x', '010-7777-0001'))], $now);
$check($info(['phone' => '', 'birth' => '', 'first' => true])[0] === 200 && count($seen()) === 1, '앱을 열 때 온 빈 번호는 적어 둔 것을 지우지 않음');
$check($info(['phone' => '', 'birth' => ''])[0] === 200 && $seen() === [] && $run(['findable' => null], 'info')[1] === ['on' => false], '번호를 지우면 번호로 찾아지지 않음');
$check($info([], 'other')[0] === 200, '지운 번호는 다른 계정이 쓸 수 있음'); $run(['drop' => true], 'other');
Person::claim($dir, Person::plain('돌아온', '010-7777-0002'), '@back:talk.test'); Person::drop($dir, '@back:talk.test', 30); Person::claim($dir, Person::plain('돌아온', '010-7777-0002'), '@again:talk.test');
Person::clear($dir, '@again:talk.test'); $was = Person::isBack($dir, '@again:talk.test'); Person::claim($dir, Person::plain('돌아온', '010-7777-0003'), '@again:talk.test');
$check($was && Person::isBack($dir, '@again:talk.test'), '번호를 지웠다가 다시 적어도 다시 가입한 표시는 남음'); Person::drop($dir, '@again:talk.test');
unlink("$dir/desk.json");
$run(['drop' => true], 'info');
$first = fn (string $n, string $p, string $who) => $run(['person' => ['name' => $n, 'phone' => $p, 'first' => true]], $who);
$check($first('옛이름', '010-9999-9999', 'kakao')[0] === 200 && $person('홍길동', '010-1234-5678')[0] === 409, '앱을 열 때 온 옛 정보가 새로 적은 것을 밀어내지 않음');
foreach ([['', '01012345678'], ['홍길동', ''], ['홍길동', '1234'], ['홍길동', '전화없음'], [str_repeat('가', 41), '01012345678']] as [$n, $p]) $check($person($n, $p)[0] === 422, "틀린 값: $n $p");
$check($run(['person' => 'x'])[0] === 422 && $run(['person' => ['name' => 'a', 'phone' => '01012345678']], 'nobody')[0] === 401, '모양과 로그인 확인');
$raw = (string) file_get_contents("$dir/people.json"); $check(!str_contains($raw, '01012345678'), '번호를 그대로 저장하지 않음'); $check(!str_contains((string) json_encode(json_decode($raw), JSON_UNESCAPED_UNICODE), '홍길'), '이름을 그대로 저장하지 않음');
$run(['drop' => true], 'kakao'); $check($person('홍길동', '010-1234-5678')[0] === 200, '탈퇴하면 다시 쓸 수 있음');
$check($run(['can' => 'moonlight'])[0] === 409 && $run(['can' => 'brand_new1'])[1] === ['can' => true] && $run(['find' => 'brand_new1'])[0] === 404 && $run(['can' => 'admin'])[0] === 422, '아이디 중복 확인은 묻기만 함');
// 전화번호로 친구 찾기. 해시는 앱의 시험(phonebook.test.ts)과 같은 값
$H = 'a5nRxdETG2B4S1g5sv3tORBxRuGS1SBLmvUAN196zPc'; $h2 = rtrim(strtr(base64_encode(hash('sha256', '821099998888 msisdn kkakkabatalk-1', true)), '+/', '-_'), '=');
$person('김민수', '010-9999-8888', 'minsu'); $person('홍길동', '010-1234-5678', 'kakao');
$check(Phonebook::hash(Person::plain('x', '+82 10-1234-5678')) === $H, '앱과 같은 해시');
$check($run(['known' => [$H, $h2]], 'minsu')[1] == ['users' => (object) []] && $run(['findable' => null], 'kakao')[1] === ['on' => false], '켜지 않은 사람은 찾아지지 않음');
$check($run(['findable' => ['name' => '홍길동', 'phone' => '010-9999-8888']], 'kakao')[0] === 422, '내가 적은 번호로만 켤 수 있음');
$check($run(['findable' => ['name' => '홍길동', 'phone' => '01012345678']], 'kakao')[1] === ['on' => true] && $run(['known' => [$H, $h2]], 'minsu')[1] == ['users' => (object) [$H => '@kakao_123:talk.test']], '켜면 찾아짐');
$check($run(['known' => [$H]], 'kakao')[1] == ['users' => (object) []], '나는 나오지 않음');
$pb = (string) file_get_contents("$dir/phonebook.json"); $check(!str_contains($pb, $H) && !str_contains($pb, $h2), '물어본 값도 켠 사람의 해시도 그대로 남기지 않음');
$person('김민수', '010-1234-5678', 'minsu'); $run(['findable' => ['name' => '김민수', 'phone' => '010-1234-5678']], 'minsu');
$check((array) Phonebook::find($dir, '@third:talk.test', [$H], $now) === [], '두 계정이 같은 번호를 켜면 아무도 찾아 주지 않음');
$person('김민수', '010-9999-8888', 'minsu'); $check(Phonebook::find($dir, '@third:talk.test', [$H, $h2], $now) === [$H => '@kakao_123:talk.test', $h2 => '@minsu:talk.test'], '번호를 바꾸면 찾는 번호도 바뀜');
foreach ([[], 'x', ['x'], [$H, 3], ['a' => $H], array_fill(0, 1001, $H)] as $b) $check($run(['known' => $b], 'minsu')[0] === 400, '틀린 찾기 요청');
$check(Phonebook::find($dir, '@greedy:talk.test', array_fill(0, 3001, $H), $now) === null && Phonebook::find($dir, '@greedy:talk.test', array_fill(0, 3000, $H), $now) !== null && Phonebook::find($dir, '@greedy:talk.test', [$H], $now) === null && Phonebook::find($dir, '@greedy:talk.test', [$H], $now + 86400) !== null, '하루에 찾는 수를 막음');
// 자동 비교는 한 분 안에 세 묶음이 와도 허용한다. 일일 합계는 회원별로 잠근다.
$now += 86400;
$batch = array_map(fn($i) => rtrim(strtr(base64_encode(hash('sha256', "addr-$i", true)), '+/', '-_'), '='), range(1,3000));
$batch[0] = $H;
$cfg['adminToken'] = str_repeat('x',16);
$probe = function(array $list) use ($cfg,$http,&$now) {
    return (new Handle($cfg,$http))->handle('POST',['origin'=>'https://talk.test','authorization'=>'Bearer token-of-minsu'],json_encode(['known'=>$list]),'10.0.0.4',$now);
};
foreach (array_chunk($batch,1000) as $list) $check($probe($list)[0]===200, '천 건씩 자동 동기화');
$check($probe([$H])[0]===429,'하루 3000개 제한');
$check(!str_contains(file_get_contents("$dir/phonebook.json"),$batch[123]),'요청값 미보관');
$now += 86400;
$ignore = ['@minsu:talk.test'=>[]];
$check((array)$probe([$H])[1]['users'] === [],'상대가 차단');
$ignore = null;
$check((array)$probe([$H])[1]['users'] === [],'차단 확인 실패 시 비공개');
$ignore = [];
$check((array)$probe([$H])[1]['users'] === [$H=>'@kakao_123:talk.test'],'차단 해제');
for ($i=0;$i<7;$i++) $limited=$probe([$H]);
$check($limited[0]===429,'반복 조회 제한');
$now += 61;
for ($i=0;$i<6;$i++) $check($probe([$H])[0]===200,'하루 요청 수 안쪽');
$check($probe([$H])[0]===429,'작은 목록 반복 한도');
$check(Phonebook::visible([$H=>'@kakao_123:talk.test'],'@minsu:talk.test',[],$http)===[],'관리 권한이 없으면 공개하지 않음');
$check($run(['findable' => false], 'minsu')[1] === ['on' => false] && Phonebook::find($dir, '@third:talk.test', [$h2], $now) === [], '끄면 바로 사라짐');
$run(['drop' => true], 'kakao'); $check(Phonebook::find($dir, '@third:talk.test', [$H], $now) === [], '탈퇴하면 사라짐');
file_put_contents("$dir/handles.json", '{broken'); $check($run(['set' => 'sunlight'])[0] === 503 && file_get_contents("$dir/handles.json") === '{broken', '파일이 손상되면 덮어쓰지 않음');
for ($i = 0; $i < 11; $i++) $r = (new Handle($cfg, $http))->handle('POST', ['origin' => 'https://talk.test', 'authorization' => 'Bearer token-of-minsu'], '{"set":"ab"}', '10.0.0.2', $now);
$check($r[0] === 429, '너무 자주 바꾸기 막음');

array_map('unlink', array_merge(glob("$dir/rate/*") ?: [], array_filter(glob("$dir/*") ?: [], 'is_file'))); @rmdir("$dir/rate"); @rmdir($dir);
echo "handle: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
