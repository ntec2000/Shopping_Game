<?php
declare(strict_types=1);
// 통계·월정액 관리·단골과 생일 할인권. kg_test_ 일회용 DB에서만.
require __DIR__ . '/../src/autoload.php';

use Kkb\{App, Config, Db};
use Kkb\Auth\GuestCookieAuth;
use Kkb\Http\{ApiError, Request};
use Kkb\Pay\{MemberCare, Membership};
use Kkb\Services\{Campaigns, Mall, Stats, Stores, TalkRelay, Withdraw};

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
if (!preg_match('/^kg_test_[a-z0-9_]+$/D', (string) $db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('test DB only');
$conf = function (array $on, array $more = []) { $c = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor(); $v = array_replace_recursive(Config::DEFAULTS, ['features' => array_fill_keys($on, 1)], $more); (new ReflectionProperty(Config::class, 'values'))->setValue($c, $v); return $c; };
$cfg = $conf(['stats', 'regulars', 'membership', 'shopmall', 'chatads', 'shoporders']);
$mall = new Mall($db, $cfg, new Stores($db, $cfg));
$pass = 0; $fail = 0; $check = function (bool $ok, string $n) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$code = function (callable $f) { try { $f(); return 'OK'; } catch (ApiError $e) { return $e->codeName; } };
$auth = new GuestCookieAuth($db, str_repeat('m', 40), 'https://talk.test', '/api', true);
$users = [];
$user = function (string $nick) use ($auth, $db, &$users) { [$uid] = $auth->issue(new Request('POST', '/v1/auth/guest', ['origin' => 'https://talk.test'], '')); $users[] = $uid;
    $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ['@in-' . substr($uid, 0, 13) . ':test.invalid', $uid]);
    $db->run('INSERT INTO kg_reward_wallets (user_id, balance, nickname) VALUES (?, 0, ?) ON DUPLICATE KEY UPDATE nickname = VALUES(nickname)', [$uid, $nick]); return $uid; };
$mx = fn ($u) => $db->one('SELECT matrix_user_id m FROM kg_matrix_accounts WHERE user_id = ?', [$u])['m'];
$relay = new TalkRelay('https://talk.test/admin', str_repeat('k', 40)); $creator = ''; $roomKind = 'board';
$relay->fetch = function ($u, $h, $raw) use (&$creator, &$roomKind) { $b = json_decode($raw, true); return $b['roomId'] === '!none:test.invalid' ? [404, null] : [200, ['roomId' => $b['roomId'], 'owner' => $b['action'] === 'room-owner' && $creator === $b['userId'], 'kind' => $roomKind]]; };
$new = fn (?Config $c = null) => new Stats($db, $c ?? $cfg, $mall, $relay);
$file = sys_get_temp_dir() . '/kg-insight-' . getmypid() . '.json'; $mall->adminsFile = $file;
$see = fn (string $u, string $k, string $s, string $w, string $t = '', string $f = '') => $new()->seen($u, ['items' => [['k' => $k, 's' => $s, 'w' => $w, 't' => $t, 'f' => $f]]]);
$shift = fn (string $sc, int $days) => $db->run('UPDATE kg_stat_n SET day = day - INTERVAL ? DAY WHERE sc = ?', [$days, $sc]);
$sc = fn (string $k, string $s) => substr(hash('sha256', "$k|$s", true), 0, 16);
$metric = fn (array $r, string $k) => array_column($r['metrics'], null, 'key')[$k];
$now = $db->nowMs(); $today = Db::kstDay($now);
try {
    $boss = $user('총괄'); $owner = $user('사장'); $other = $user('옆 가게'); $staff = $user('직원'); $a = $user('손님하나'); $b = $user('손님둘');
    file_put_contents($file, json_encode(['owner' => $mx($boss), 'admins' => []]));
    $shop = 's' . bin2hex(random_bytes(8)); $shop = substr($shop, 0, 16); $shop2 = substr('s' . bin2hex(random_bytes(8)), 0, 16); $item = 'i' . substr(bin2hex(random_bytes(10)), 0, 19);
    $cp = fn (string $kind, array $x = []) => ['id' => substr('c' . bin2hex(random_bytes(10)), 0, 20), 'title' => "$kind 할인", 'off' => 1000, 'pct' => 0, 'max' => 0, 'min' => 0, 'until' => $now + 30 * 86400000, 'kind' => $kind] + $x;
    $again = $cp('again', ['visits' => 2]); $bday = $cp('birthday'); $memb = $cp('member');
    $data = json_encode(['name' => '시험 가게', 'sellerType' => 'business', 'coupons' => [$again, $bday, $memb], 'staff' => [$mx($staff)]], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    $db->run("INSERT INTO kg_mall_shops (id, owner_id, status, data) VALUES (?, ?, 'APPROVED', ?), (?, ?, 'APPROVED', '{\"name\":\"옆\",\"coupons\":[]}')", [$shop, $owner, $data, $shop2, $other]);
    $db->run("INSERT INTO kg_mall_items (id, shop_id, status, data, page) VALUES (?, ?, 'open', '{\"name\":\"소금빵\"}', '[]')", [$item, $shop]);
    foreach ([[$again], [$bday], [$memb]] as [$c]) $db->run('INSERT INTO kg_coupon_names (coupon_id, shop_id, title) VALUES (?, ?, ?)', [$c['id'], $shop, $c['title']]);
    $ad1 = bin2hex(random_bytes(16)); $ad2 = bin2hex(random_bytes(16)); $adOff = bin2hex(random_bytes(16));
    foreach ([[$ad1, '빵 하나', 'active'], [$ad2, '빵 둘', 'active'], [$adOff, '멈춘 빵', 'paused']] as [$id, $t, $st]) $db->run('INSERT INTO kg_campaigns (id, shop, title, url, keywords, cpc, daily_limit, state) VALUES (?, ?, ?, ?, ?, 10, 100, ?)', [$id, $shop, $t, '#/mall', $t === '빵 둘' ? '["빵집","소금빵"]' : '["소금빵","빵집"]', $st]);
    $ad = 'c-' . substr($ad1, 0, 30);

    // 세기
    $see($a, 'shop', $shop, 'item', $item, 'search'); $see($a, 'shop', $shop, 'item', $item, 'home'); $see($a, 'shop', $shop, 'view'); $see($b, 'shop', $shop, 'view', '', 'map');
    $see($owner, 'shop', $shop, 'view'); $see($staff, 'shop', $shop, 'view');
    $n = fn (string $k, string $s, string $w) => (int) $db->one('SELECT COALESCE(SUM(n), 0) n FROM kg_stat_n WHERE sc = ? AND what = ?', [$sc($k, $s), $w])['n'];
    $check($n('shop', $shop, 'view') === 2 && $n('shop', $shop, 'item') === 1, '같은 사람은 하루 한 번, 주인·직원은 빼고 셈');
    $see($a, 'shop', 's000000000000000', 'view'); $see($a, 'ad', 'c-' . str_repeat('0', 30), 'show'); $see($a, 'ad', 'c-' . substr($adOff, 0, 30), 'show');
    $check($n('shop', 's000000000000000', 'view') === 0 && $n('ad', 'c-' . str_repeat('0', 30), 'show') === 0 && $n('ad', 'c-' . substr($adOff, 0, 30), 'show') === 0, '없는 가게·없는 광고·멈춘 광고는 세지 않음');
    foreach ([['k' => 'shop', 's' => $shop, 'w' => 'order'], ['k' => 'room', 's' => 'x', 'w' => 'view'], ['k' => 'shop', 's' => $shop, 'w' => 'item'], ['k' => 'shop', 's' => $shop, 'w' => 'view', 'f' => 'evil'], ['k' => 'story', 's' => $mx($a), 'w' => 'read', 't' => "a' OR 1"], ['k' => 'shop', 's' => $shop, 'w' => 'view', 'text' => '안녕']] as $bad) $check(in_array($code(fn () => $new()->seen($a, ['items' => [$bad]])), ['BAD_STATS', 'UNKNOWN_FIELD'], true), '받지 않는 값: ' . json_encode($bad, JSON_UNESCAPED_UNICODE));

    // 부풀리기: 없는 상품, 남의 가게 상품, 한 가게에서 너무 많이
    $rowsOf = fn () => (int) $db->one('SELECT COUNT(*) n FROM kg_stat_seen')['n']; $was = $rowsOf(); $fake = $user('부풀림');
    $see($fake, 'shop', $shop, 'item', 'i' . str_repeat('0', 19)); $see($fake, 'shop', $shop2, 'item', $item);
    $check($rowsOf() === $was && $n('shop', $shop, 'item') === 1 && $n('shop', $shop2, 'item') === 0, '없는 상품과 남의 가게 상품은 세지 않음');
    for ($i = 0; $i < 3; $i++) $new()->seen($fake, ['items' => array_map(fn ($j) => ['k' => 'story', 's' => $mx($a), 'w' => 'read', 't' => '$fake' . ($i * 30 + $j)], range(1, 30))]);
    $check($n('story', $mx($a), 'read') <= 30 && $n('story', $mx($a), 'read') >= 25 && $n('story', $mx($a), 'view') === 1, '한 사람이 한 스토리에서 하루 30번까지만');
    $many = $user('여러 곳'); $w = (new ReflectionMethod(Stats::class, 'who'))->invoke($new(), $today, $many);
    for ($i = 0; $i < 400; $i++) $db->run('INSERT INTO kg_stat_seen (span, who, k) VALUES (?, ?, ?)', [$today, $w, random_bytes(16)]);
    $see($many, 'shop', $shop2, 'view'); $check($n('shop', $shop2, 'view') === 0, '한 사람이 하루에 남길 수 있는 기록은 400개까지');
    $db->run('DELETE FROM kg_stat_n WHERE sc = ?', [$sc('story', $mx($a))]);

    // 광고 결과 잇기
    $see($a, 'ad', $ad, 'show', '', 'chat'); $see($a, 'ad', $ad, 'click'); $see($b, 'ad', $ad, 'show');
    $new()->did($a, 'shop', $shop, 'ask'); $new()->did($a, 'shop', $shop, 'ask'); $new()->did($b, 'shop', $shop, 'ask'); $new()->did($a, 'shop', $shop, 'coupon'); $see($a, 'shop', $shop, 'talk');
    $check($n('ad', $ad, 'ask') === 1 && $n('ad', $ad, 'coupon') === 1 && $n('ad', $ad, 'talk') === 1 && $n('shop', $shop, 'coupon') === 1, '광고를 누른 사람이 한 문의·할인권·톡만 광고 결과로');
    $new($conf([]))->did($b, 'shop', $shop, 'coupon'); $check($n('shop', $shop, 'coupon') === 1, '스위치가 꺼지면 세지 않음');

    // 저장된 것에 회원 번호가 없음, 이틀 뒤 소금과 확인 값이 지워짐
    $dump = json_encode(array_map(fn ($r) => array_map(fn ($v) => bin2hex((string) $v) . '|' . preg_replace('/[^\x20-\x7e]/', '', (string) $v), $r), [...$db->all('SELECT * FROM kg_stat_seen'), ...$db->all('SELECT * FROM kg_stat_n')]));
    $check(!str_contains($dump, $a) && !str_contains($dump, bin2hex($a)) && !str_contains($dump, $mx($a)), '통계 표에 회원 번호와 톡 아이디가 없음');
    $old = Db::kstDay($now - 2 * 86400000);
    $db->run('UPDATE kg_stat_seen SET span = ? WHERE span = ?', [$old, $today]); $db->run('UPDATE kg_stat_salt SET span = ? WHERE span = ?', [$old, $today]);
    $new()->did($a, 'shop', $shop, 'order');
    $check($n('ad', $ad, 'order') === 0, '이틀 전에 누른 광고는 결과로 잇지 않음');
    $db->run('INSERT INTO kg_stat_salt (span, salt) VALUES (?, ?), (?, ?)', ['2025-01', random_bytes(32), Db::kstDay($now - 86400000), random_bytes(32)]);
    $db->run("INSERT INTO kg_stat_n (sc, what, day, hour, kind, n) VALUES (?, 'view', ?, 1, 'app', 1)", [str_repeat('z', 16), Db::kstDay($now - 500 * 86400000)]);
    $see($a, 'app', '', 'view'); $db->run("UPDATE kg_stat_sweep SET day = '2026-01-01'");
    $check(Stats::sweep($db) && !Stats::sweep($db), '지우기는 하루에 한 번');
    $check(!$db->one("SELECT 1 FROM kg_stat_salt WHERE span = '2025-01'") && $db->one('SELECT 1 FROM kg_stat_salt WHERE span = ?', [Db::kstDay($now - 86400000)]) && $db->one('SELECT 1 FROM kg_stat_salt WHERE span = ?', [substr($today, 0, 7)]) !== false && !$db->one('SELECT 1 FROM kg_stat_n WHERE sc = ?', [str_repeat('z', 16)]), '지난달 소금과 400일 지난 합계는 지우고 어제 소금은 남김');
    $check(!$db->one('SELECT 1 FROM kg_stat_seen WHERE span = ?', [$old]) && !$db->one('SELECT 1 FROM kg_stat_salt WHERE span = ?', [$old]), '이틀 지난 소금과 확인 값(광고 누름 포함)이 지워짐');

    // 권한
    $r = fn (string $u, string $k, string $s = '', int $d = 7) => $new()->report($u, ['kind' => $k, 'scope' => $s, 'days' => (string) $d]);
    $shift($sc('shop', $shop), 1); $shift($sc('ad', $ad), 1);
    $x = $r($owner, 'shop');
    $check($metric($x, 'view')['total'] === 2 && $x['top'][0]['title'] === '소금빵' && count($x['hours']) === 48 && count($metric($x, 'view')['daily']) === 7 && $x['ads'][0]['id'][0] === 'c', '가게 통계');
    $check($r($other, 'shop')['scope'] === $shop2 && $metric($r($other, 'shop', $shop), 'view')['total'] === 0, '남의 가게 번호를 보내도 내 가게만');
    $check($code(fn () => $r($other, 'ad', $ad)) === 'NOT_FOUND' && $code(fn () => $r($a, 'shop')) === 'NOT_FOUND' && $code(fn () => $r($owner, 'admin')) === 'NOT_ADMIN' && $code(fn () => $r($a, 'x')) === 'BAD_STATS', '남의 광고·관리자 통계는 못 봄');
    $check($metric($r($owner, 'ad', $ad), 'click')['total'] === 1, '내 광고 통계');
    $check($metric($r($boss, 'admin'), 'show')['total'] >= 2, '관리자 통계');
    $db->run("UPDATE kg_mall_shops SET owner_id = ? WHERE id = ?", [$new2 = $user('새 주인'), $shop]);
    $check($code(fn () => $r($owner, 'shop')) === 'NOT_FOUND' && $code(fn () => $r($owner, 'ad', $ad)) === 'NOT_FOUND' && $metric($r($new2, 'shop'), 'view')['total'] === 2, '가게 주인이 바뀌면 옛 주인은 못 봄');
    $db->run("UPDATE kg_mall_shops SET owner_id = ?, status = 'REJECTED' WHERE id = ?", [$owner, $shop]);
    $check($code(fn () => $r($owner, 'shop')) === 'NOT_FOUND' && $code(fn () => $r($owner, 'ad', $ad)) === 'NOT_FOUND', '닫힌 가게는 못 봄');
    $db->run("UPDATE kg_mall_shops SET status = 'APPROVED' WHERE id = ?", [$shop]);
    $see($b, 'story', $mx($a), 'read', '$ev1'); $see($a, 'story', $mx($a), 'read', '$ev1'); $shift($sc('story', $mx($a)), 1);
    $check($metric($r($a, 'story', $mx($b)), 'read')['total'] === 1 && $metric($r($b, 'story', $mx($a)), 'read')['total'] === 0, '스토리는 언제나 내 것만, 내가 본 것은 빼기');

    // 게시판: 만든 사람만, 연 뒤부터
    $room = '!b' . bin2hex(random_bytes(6)) . ':test.invalid'; $creator = $mx($a);
    $see($b, 'board', $room, 'view'); $check($n('board', $room, 'view') === 0, '주인이 통계를 열기 전에는 세지 않음');
    $check($code(fn () => $r($b, 'board', $room)) === 'NOT_FOUND' && $code(fn () => $r($a, 'board', '!none:test.invalid')) === 'NOT_FOUND' && $code(fn () => $r($a, 'board', $room)) === 'OK' && $code(fn () => $r($b, 'board', $room)) === 'NOT_FOUND', '게시판은 만든 사람만');
    $see($b, 'board', $room, 'read', '$p1'); $see($a, 'board', $room, 'read', '$p1'); $check($n('board', $room, 'read') === 1, '게시판 글 보기');
    $check((array) $new()->boardReads(['room' => $room])['reads'] === ['$p1' => 1] && (array) $new()->boardReads(['room' => '!none:test.invalid'])['reads'] === [] && $code(fn () => $new()->boardReads(['room' => 'x'])) === 'BAD_STATS', '글마다 읽은 수의 합계만, 켜지 않은 게시판은 빈 값');

    $creator = $mx($b); $check($code(fn () => $r($a, 'board', $room)) === 'NOT_FOUND' && $code(fn () => $r($b, 'board', $room)) === 'OK', '방장이 바뀌면 옛 방장은 막히고 새 방장이 봄');
    $creator = $mx($a); $check($code(fn () => $r($a, 'board', $room)) === 'OK', '다시 방장'); $roomKind = ''; $check($code(fn () => $r($a, 'board', '!direct:test.invalid')) === 'NOT_FOUND', '게시판이 아닌 방은 만든 사람도 못 봄'); $roomKind = 'board';

    // 10명 미만 숨기기
    $h = fn (array $c) => array_column(Stats::hide($c)['cells'], 'n', 'cell');
    $check($h(['f' => 9, 'm' => 40]) === [] && $h(['f' => 12, 'm' => 43]) === ['f' => 10, 'm' => 40] && $h(['a' => 3, 'b' => 4, 'c' => 11, 'd' => 50]) === ['d' => 50] && $h(['a' => 3, 'b' => 8, 'c' => 50]) === ['c' => 50] && $h([]) === [], '숨긴 칸을 빼기로 알 수 없음');
    for ($i = 0; $i < 22; $i++) { $u = $user("표본$i"); $new()->about($u, ['agree' => true, 'sex' => $i < 12 ? 'f' : 'm', 'born' => 1990, 'region' => $i < 9 ? '서울' : null]); $see($u, 'shop', $shop, 'view'); $see($u, 'shop', $shop, 'item', $item); }
    $check($r($owner, 'shop')['people']['groups']['view']['sex']['cells'] === [], '이번 달 사람 정보는 보이지 않음');
    $db->run('UPDATE kg_stat_who SET day = ? WHERE sc = ?', [substr($today, 0, 7) . '-01', $sc('shop', $shop)]); $check($r($owner, 'shop')['people']['groups']['view']['sex']['cells'] === [] && $r($owner, 'shop')['people']['month'] < substr($today, 0, 7), '이번 달은 며칠이 지나도 보이지 않음');
    $db->run('UPDATE kg_stat_who SET day = ? WHERE sc = ?', [date('Y-m-d', strtotime(substr($today, 0, 7) . '-01 -1 day')), $sc('shop', $shop)]);
    $g = $r($owner, 'shop')['people']['groups']['view'];
    $check(array_column($g['sex']['cells'], 'n', 'cell') === ['f' => 10, 'm' => 10] && $g['region']['cells'] === [] && $g['region']['hidden'], '성별은 5명 단위, 9명인 지역은 숨김');

    // 동의한 정보
    $check($code(fn () => $new()->about($a, ['agree' => true, 'born' => (int) substr($today, 0, 4) - 13])) === 'TOO_YOUNG' && $code(fn () => $new()->about($a, ['agree' => true, 'sex' => 'x'])) === 'BAD_ABOUT', '만 14세 미만과 틀린 값은 받지 않음');
    $new()->about($a, ['agree' => true, 'sex' => 'f', 'born' => 1995]); $p = $db->one('SELECT * FROM kg_people WHERE uid = ?', [$a]);
    $check($p['sex_ms'] !== null && $p['born_ms'] !== null && $p['region_ms'] === null, '항목마다 동의 시각');
    $new()->about($a, ['birthday' => substr($today, 5, 2) . '-15']); $new()->about($a, ['agree' => false]); $p = $db->one('SELECT * FROM kg_people WHERE uid = ?', [$a]);
    $check($p['sex'] === null && $p['born'] === null && $p['sex_ms'] === null && $p['bday'] !== null, '동의를 거두면 값이 바로 지워지고 생일 동의는 따로');
    $check($code(fn () => $new()->about($a, ['birthday' => '01-01'])) === 'BIRTHDAY_LOCKED' && $code(fn () => $new()->about($a, ['birthday' => substr($today, 5, 2) . '-15'])) === 'OK' && $new()->about($a)['birthdayFrom'] > $now, '생일은 1년에 한 번만 바꿈, 같은 값 저장은 됨');
    $new()->about($a, ['birthday' => null]); $check($code(fn () => $new()->about($a, ['birthday' => '02-02'])) === 'BIRTHDAY_LOCKED' && $db->one('SELECT bday, bday_ms FROM kg_people WHERE uid = ?', [$a]) === ['bday' => null, 'bday_ms' => null], '지웠다 다시 넣어도 바꾼 것, 생일은 바로 지워짐');
    $db->run('UPDATE kg_people SET bday_set_ms = ? WHERE uid = ?', [$now - 366 * 86400000, $a]); $check($code(fn () => $new()->about($a, ['birthday' => substr($today, 5, 2) . '-15'])) === 'OK', '1년이 지나면 바꿀 수 있음');
    $new()->about($b, ['agree' => true, 'born' => (int) substr($today, 0, 4) - 17]);
    $check(!$db->one('SELECT 1 FROM kg_people p WHERE p.uid = ? AND ' . Stats::targetable((int) substr($today, 0, 4)), [$b]) && (int) $db->one('SELECT COUNT(*) n FROM kg_people p WHERE ' . Stats::targetable((int) substr($today, 0, 4)))['n'] >= 22, '미성년자는 맞춤 광고 대상이 아님');
    $new()->about($b, ['agree' => false]); $check(!$db->one('SELECT 1 FROM kg_people WHERE uid = ?', [$b]), '둘 다 거두면 줄도 지움');

    // 광고 비교
    $v = fn ($s1, $c1, $s2, $c2, $d) => Stats::verdict(['show' => $s1, 'click' => $c1], ['show' => $s2, 'click' => $c2], $d);
    $check($v(100, 50, 100, 1, 30) === 'early' && $v(1000, 100, 1000, 20, 3) === 'early' && $v(1000, 100, 1000, 20, 7) === 'a' && $v(1000, 20, 1000, 100, 7) === 'b' && $v(300, 30, 300, 33, 20) === 'same' && $v(1000, 60, 1000, 40, 10) === 'early' && $v(300, 0, 300, 0, 20) === 'same', '자료가 적거나 차이가 뚜렷하지 않으면 이겼다고 하지 않음');
    $check($code(fn () => $new()->startPair($other, ['a' => $ad1, 'b' => $ad2])) === 'BAD_PAIR' && $code(fn () => $new()->startPair($owner, ['a' => $ad1, 'b' => $adOff])) === 'BAD_PAIR' && $code(fn () => $new()->startPair($owner, ['a' => $ad1, 'b' => $ad2])) === 'OK' && $code(fn () => $new()->startPair($owner, ['a' => $ad1, 'b' => $ad2])) === 'PAIR_RUNNING', '내 광고 두 개만, 한 번에 하나');
    $cards = array_column(Campaigns::chatAds($db, Stats::split($db, $cfg)), null, 'title'); $pid = $new()->pairs($owner)['pairs'][0]['id'];
    $check($cards['빵 하나']['pair'] === "$pid:0" && $cards['빵 둘']['pair'] === "$pid:1" && $new()->pairs($owner)['pairs'][0]['verdict'] === 'early', '광고 목록에 비교 표시');
    $check($code(fn () => $new()->endPair($other, $pid)) === 'NOT_FOUND' && $code(fn () => $new()->endPair($owner, $pid)) === 'OK' && Stats::split($db, $cfg) === [], '비교 끝내기');

    // 주간 성적표
    $shift($sc('shop', $shop), 7);
    $w = $new()->weekly($owner); $check($w['on'] && isset($w['report']['view']) && gmdate('N', strtotime($w['from'])) === '1', '지난주 성적표');
    $check($new()->weekly($owner, ['on' => false])['report'] === null && $new()->weekly($a)['report'] === null, '끄면 안 옴, 가게가 없으면 없음');

    // 월정액: 돈을 낸 기록 없이는 회원이 되지 않는다
    $care = new MemberCare($db, $cfg, $mall);
    $db->run('INSERT INTO kg_members (uid, until_ms) VALUES (?, ?)', [$b, $now + 86400000]);
    $check(!Membership::active($db, $b) && Membership::winRate($db, $b, 10) === 100 && $code(fn () => $mall->claim($b, $memb['id'])) === 'NOT_FOR_YOU', '결제 장부가 없으면 혜택도 없음');
    $check($code(fn () => $care->quit($a, true)) === 'NOT_MEMBER' && $care->perks($a)['status'] === 'none' && $code(fn () => (new MemberCare($db, $conf([]), $mall))->perks($a)) === 'FEATURE_OFF', '회원이 아니면 해지할 것이 없고, 꺼지면 막힘');
    $pay = fn (string $u) => Membership::apply($db, ['uid' => $u, 'id' => bin2hex(random_bytes(16)), 'paid_ms' => $db->nowMs()], 9900);
    $pay($a); $check(Membership::active($db, $a) && $care->perks($a)['status'] === 'active' && Membership::winRate($db, $a, 50) === 50, '돈을 내면 회원, 할인율은 설정 값');
    $check($care->quit($a, true)['status'] === 'ending' && Membership::active($db, $a) && $care->quit($a, false)['status'] === 'active', '해지해도 낸 기간은 쓰고, 되돌릴 수 있음');
    $care->quit($a, true); $pay($a); $check($care->perks($a)['status'] === 'active' && count($care->perks($a)['periods']) === 2, '다시 사면 해지가 풀림');
    MemberCare::record($db, $a, 'win', $ad1, '낙찰', 500); MemberCare::record($db, $a, 'win', $ad1, '낙찰', 500); $check($care->perks($a)['saved'] === 500, '혜택은 한 번만 적음');
    $s = $care->admin($boss); $check($s['active'] >= 1 && count($s['daily']) === 90 && end($s['daily'])['n'] >= 1 && $code(fn () => $care->admin($a)) === 'NOT_ADMIN' && $code(fn () => $care->save($a, ['winPermille' => 50])) === 'NOT_ADMIN' && $code(fn () => $care->save($boss, ['winPermille' => 101])) === 'BAD_RATE', '관리자 현황과 할인율 권한');

    // 단골·생일·회원 할인권
    $order = fn (string $u) => $db->run("INSERT INTO kg_mall_orders (id, user_id, shop_id, shop_name, lines_json, total, status, log_json, created_at) VALUES (?, ?, ?, '시험', '[]', 1000, 'picked', '[]', UTC_TIMESTAMP(3))", [bin2hex(random_bytes(16)), $u, $shop]);
    $order($a); $check($code(fn () => $mall->claim($a, $again['id'])) === 'NOT_FOR_YOU', '한 번 온 손님은 단골이 아님');
    $check($code(fn () => $mall->claim($a, $bday['id'])) === 'NOT_FOR_YOU', '생일을 바꾼 달에는 생일 할인권을 주지 않음');
    $db->run('UPDATE kg_people SET bday_set_ms = ? WHERE uid = ?', [strtotime(substr($today, 0, 7) . '-01 00:00:00 +09:00 -1 day') * 1000, $a]); $check($code(fn () => $mall->claim($a, $bday['id'])) === 'NOT_FOR_YOU', '바꾼 다음 달에도 주지 않음');
    $db->run('UPDATE kg_people SET bday_set_ms = ? WHERE uid = ?', [$now - 70 * 86400000, $a]);
    $order($a); $kinds = array_column($mall->offers($a)['new'], 'kind'); sort($kinds);
    $check($kinds === ['again', 'birthday', 'member'] && $mall->offers($a)['new'] === [], '조건이 맞으면 서버가 한 번만 넣어 줌');
    $new()->about($a, ['birthday' => null]); $check($code(fn () => $mall->claim($a, $bday['id'])) === 'NOT_FOR_YOU', '생일 동의를 거두면 생일 할인권도 없음');
    $order($b); $check(array_column($mall->offers($b)['new'], 'kind') === [], '조건이 안 맞으면 안 줌');
    $check($r($owner, 'shop')['regular'] === ['all' => 2, 'again' => 1], '다시 온 손님 수는 합계만');

    // 회원 할인권을 쓰면 전액 환불이 막히고, 그 주문이 취소되면 다시 풀린다
    $cfgT = $conf(['membership', 'tableorder', 'shopmall']); $mallT = new Mall($db, $cfgT, new Stores($db, $cfgT)); $f = $user('할인 쓴 회원'); $lot = bin2hex(random_bytes(16)); $pr = ['uid' => $f, 'id' => $lot, 'paid_ms' => $db->nowMs()];
    Membership::apply($db, $pr, 9900); $mallT->claim($f, $memb['id']);
    $sd = json_decode($db->one('SELECT data FROM kg_mall_shops WHERE id = ?', [$shop])['data'], true) + ['tables' => 3, 'tableSecret' => 'tk', 'offDays' => [], 'open' => 0, 'close' => 1440];
    $db->run('UPDATE kg_mall_shops SET data = ? WHERE id = ?', [json_encode($sd, JSON_UNESCAPED_UNICODE), $shop]);
    $db->run('UPDATE kg_mall_items SET data = ? WHERE id = ?', [json_encode(['name' => '소금빵', 'price' => 5000, 'stock' => 9, 'variants' => [], 'max' => 9, 'prep' => 0, 'deal' => null, 'sale' => 0], JSON_UNESCAPED_UNICODE), $item]);
    $buy = fn () => $db->tx(fn () => $mallT->order($f, ['shopId' => $shop, 'lines' => [['id' => $item, 'key' => '', 'qty' => 1]], 'couponId' => $memb['id'], 'expectTotal' => 4000, 'table' => '1', 'tableKey' => (new ReflectionMethod(Mall::class, 'tableKey'))->invoke(null, 'tk', 1)]));
    $refund = fn () => $code(fn () => $db->tx(fn () => Membership::apply($db, $pr, -9900)));
    $oid = $buy()['id']; $check($refund() === 'USED' && $care->perks($f)['saved'] === 1000, '회원 할인권을 쓴 뒤에는 전액 환불이 안 됨');
    $db->tx(fn () => $mallT->move($f, $oid, 'cancel')); $check($care->perks($f)['count'] === 0 && $refund() === 'OK' && !Membership::active($db, $f), '취소한 주문이면 표시가 풀려 환불됨');
    $check($code($buy) === 'COUPON_CHANGED', '환불한 뒤에는 받아 둔 할인권도 못 씀');

    // 탈퇴
    $sid = $sc('shop', $shop); $sty = $sc('story', $mx($a));
    $db->run("DELETE FROM kg_mall_orders WHERE shop_id = ?", [$shop]);
    (new Withdraw($db))->run($owner, ['confirm' => '탈퇴']); (new Withdraw($db))->run($a, ['confirm' => '탈퇴']);
    $check(!$db->one('SELECT 1 FROM kg_stat_n WHERE sc IN (?, ?)', [$sid, $sty]) && !$db->one('SELECT 1 FROM kg_people WHERE uid = ?', [$a]) && !$db->one('SELECT 1 FROM kg_member_perks WHERE uid = ?', [$a]) && !$db->one('SELECT 1 FROM kg_stat_rooms WHERE owner_id = ?', [$a]) && !$db->one('SELECT 1 FROM kg_ad_pairs WHERE shop_id = ?', [$shop]), '탈퇴하면 통계·정보·혜택 기록도 지움');
} finally {
    @unlink($file);
    foreach (['kg_stat_n', 'kg_stat_who', 'kg_stat_seen', 'kg_stat_salt', 'kg_people'] as $t) $db->run("DELETE FROM $t");
    foreach ([$shop ?? '', $shop2 ?? ''] as $s) { $db->run('DELETE FROM kg_mall_items WHERE shop_id = ?', [$s]); $db->run('DELETE FROM kg_campaigns WHERE shop = ?', [$s]); $db->run('DELETE FROM kg_mall_shops WHERE id = ?', [$s]); }
    foreach ($users as $u) foreach (['kg_members' => 'uid', 'kg_charged' => 'uid', 'kg_mall_orders' => 'user_id', 'kg_mall_claims' => 'user_id', 'kg_matrix_accounts' => 'user_id', 'kg_reward_wallets' => 'user_id', 'kg_accounts' => 'user_id'] as $t => $c) $db->run("DELETE FROM $t WHERE $c = ?", [$u]);
}
echo "insight: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
