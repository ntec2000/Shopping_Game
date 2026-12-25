<?php
declare(strict_types=1);
// --unit: DB·네트워크 없음. 기본: run-api.sh의 폐기용 MariaDB. --worker: 동시 요청 시험 전용.
require __DIR__ . '/../src/autoload.php';

use Kkb\{App, Config, Db, Ledger};
use Kkb\Auth\GuestCookieAuth;
use Kkb\Coupons\KgCouponClient;
use Kkb\Http\{ApiError, Request};
use Kkb\Services\{Admin, Auction2, Withdraw};

$config = function (array $override = []): Config {
    $cfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
    (new ReflectionProperty(Config::class, 'values'))->setValue($cfg, array_replace_recursive(Config::DEFAULTS, ['features' => ['auction2' => 1], 'rateLimitPerMinute' => 10000], $override));
    return $cfg;
};
$connect = fn () => new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$origin = 'https://example.invalid';
if (($argv[1] ?? '') === '--worker') {
    $db = $connect(); $auth = new GuestCookieAuth($db, (string) getenv('A2_SECRET'), $origin);
    $app = new App($db, $auth, new KgCouponClient($db, 3), false, $config());
    echo json_encode($app->handle(new Request((string) getenv('A2_METHOD'), (string) getenv('A2_PATH'),
        ['origin' => $origin, 'cookie' => (string) getenv('A2_COOKIE'), 'idempotency-key' => (string) getenv('A2_KEY')], (string) getenv('A2_BODY'))));
    exit;
}
$pass = 0; $fail = 0;
$check = function (bool $ok, string $name) use (&$pass, &$fail): void { if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; } };
$error = function (callable $fn, string $code) use ($check): void {
    try { $fn(); $check(false, $code); } catch (ApiError $e) { $check($e->codeName === $code, $code); }
};
$bid = fn ($id, $user, $amount, $at = 100) => ['id' => $id, 'member' => $user, 'amount' => $amount, 'at' => $at];
$win = fn ($mode, $bids) => Auction2::winner($mode, $bids, 100, 1000);
$check($win('sealed', []) === null && $win('unique', []) === null && $win('candy', []) === null, '빈 회차');
$check($win('sealed', [$bid(1, 'a', 900)]) === ['member' => 'a', 'price' => 100], '혼자 봉인하면 시작 금액');
$check($win('sealed', [$bid(1, 'a', 900), $bid(2, 'b', 500)]) === ['member' => 'a', 'price' => 500], '정확히 두 번째 금액, 단계 가산 없음');
$check($win('sealed', [$bid(2, 'b', 900), $bid(1, 'a', 900)])['member'] === 'a', '동률 접수 번호');
$check($win('sealed', [$bid(1, 'a', 900, 200), $bid(2, 'b', 900, 100)])['member'] === 'b', '동률 접수 시각');
$check($win('sealed', [$bid(1, 'a', 900), $bid(2, 'a', 800), $bid(3, 'b', 500)])['price'] === 500, '계정 합침 뒤 자기 금액은 두 번째 금액에서 제외');
$check($win('unique', [$bid(1, 'a', 10), $bid(2, 'b', 10), $bid(3, 'c', 20)]) === ['member' => 'c', 'price' => 20], '겹친 최저가 제외');
$check($win('unique', [$bid(1, 'a', 10), $bid(2, 'b', 10)]) === null, '유일가 없음');
foreach (Auction2::CLASSIC as $mode) {
    $check($win($mode, [$bid(1, 'a', 100, 999), $bid(2, 'b', 1000, 1000)])['member'] === 'a', '마감 직전 포함, 정각 제외');
    $check($win($mode, [$bid(1, 'a', 100, 1001)]) === null, '마감 후 제외');
    foreach ([null, true, false, '100', 100.0, [], -100, 0, 101, PHP_INT_MAX] as $v) $error(fn () => Auction2::amount($mode, $v, 100, []), 'BAD_AMOUNT');
}
$check(Auction2::amount('unique', 10, 1000, []) === 10, '유일가 10원 시작');
$check(Auction2::amount('unique', 50, 1000, [10, 20, 30, 40]) === 50, '유일가 다섯 번째');
$error(fn () => Auction2::amount('unique', 60, 1000, [10, 20, 30, 40, 50]), 'BID_LIMIT');
$error(fn () => Auction2::amount('unique', 10, 1000, [10]), 'BID_DUPLICATE');
$error(fn () => Auction2::amount('sealed', 200, 100, [100]), 'BID_LIMIT');
$error(fn () => Auction2::amount('candy', 200, 100, [], 200), 'BAD_AMOUNT');
$check(Auction2::amount('candy', 300, 100, [], 200) === 300, '깜짝 마감 한 단계 올림');
$check(Auction2::amount('sealed', Auction2::MAX_AMOUNT, 100, []) === Auction2::MAX_AMOUNT, 'JS 정수 안전 상한');
$error(fn () => Auction2::amount('bad', 100, 100, []), 'BAD_AMOUNT');
$check(Auction2::amount('reverse', 10000, 10000, []) === 10000 && Auction2::amount('reverse', 9500, 10000, []) === 9500 && Auction2::amount('reverse', 9000, 10000, [], 9500) === 9000, '역경매: 시작 금액의 5%까지 내림');
foreach ([[10100, null], [9400, null], [9500, 9500], [8900, 9500], [9450, 9500], ['9400', 9500], [0, 100]] as [$v, $t]) $error(fn () => Auction2::amount('reverse', $v, 10000, [], $t), $t === 100 ? 'BID_FLOOR' : 'BAD_AMOUNT');
$check($win('reverse', [$bid(1, 'a', 900), $bid(2, 'b', 800), $bid(3, 'a', 700, 1000)]) === ['member' => 'b', 'price' => 800], '역경매: 마감 전 가장 낮은 값');
$h = fn ($bids, $now) => Auction2::hold($bids, 1000, 0, $now); $st = Auction2::STAGE_MS;
$check($h([], -1)['done'] === false && $h([], 0)['winner'] === null && $h([], 0)['done'], '버티기: 아무도 없으면 낙찰자 없음');
$check($h([$bid(1, 'a', 1000)], 0)['winner'] === ['member' => 'a', 'price' => 1000], '버티기: 혼자면 시작 금액');
$two = [$bid(1, 'a', 1000), $bid(2, 'b', 1000)];
$check($h($two, $st - 1)['done'] === false && count($h($two, 1)['alive']) === 2 && $h($two, 1)['price'] === 1100, '버티기: 1단계 진행');
$check($h($two, $st)['winner'] === ['member' => 'a', 'price' => 1000], '버티기: 모두 놓치면 앞 단계를 먼저 누른 사람');
$check($h([...$two, $bid(3, 'b', 1100)], $st)['winner'] === ['member' => 'b', 'price' => 1100], '버티기: 한 명만 남으면 바로 끝');
$check($h([...$two, $bid(3, 'c', 1100), $bid(4, 'b', 1100), $bid(5, 'a', 1100)], $st + 1)['alive'] === ['b' => 'b', 'a' => 'a'], '버티기: 모이기 때 없던 사람은 끼지 못함');
$all = $two; $n = 3; for ($i = 1; $i <= Auction2::STAGES; $i++) foreach (['b', 'a'] as $w) $all[] = $bid($n++, $w, 1000 + 100 * $i);
$check($h($all, $st * Auction2::STAGES)['winner'] === ['member' => 'b', 'price' => 2200] && !$h($all, $st * Auction2::STAGES - 1)['done'], '버티기: 끝까지 남으면 마지막 단계를 먼저 누른 사람');
$nonce = str_repeat('ab', 32); $id = str_repeat('a', 32); $end = 1800000000123;
$check(Auction2::commitment($id, $end, $nonce) === hash('sha256', "$id:$end:$nonce"), '공개 원문 형식');
$check(Auction2::commitment($id, $end, $nonce) === '5198a93addcb3d3f57f4a2701eb6b8d07f822e70457ab852ecb5c8334d2af020', '화면과 같은 공개 약속 시험값');
$check(Db::kstDay(1797605999999) !== Db::kstDay(1797606000000), 'KST 자정 경계');
$fake = (new ReflectionClass(Db::class))->newInstanceWithoutConstructor();
$offService = new Auction2($fake, Config::defaults(), new Ledger($fake, Config::defaults()));
$error(fn () => $offService->rooms('test'), 'FEATURE_OFF');
$error(fn () => $offService->bid('test', $id, []), 'FEATURE_OFF');
$enabledService = new Auction2($fake, $config(), new Ledger($fake, $config()));
foreach (['memberId', 'points', 'endMs', 'winPoints', 'watch', 'max'] as $field) {
    $error(fn () => $enabledService->bid('test', $id, ['amount' => 100, $field => 1]), 'UNKNOWN_FIELD');
}
$check(Config::defaults()->get('features.auction2') === 0 && isset(Admin::FEATURES['features.auction2']), '기본 꺼짐·관리자 스위치');
$check(isset(Withdraw::KEEP['kg_auction2_bids.member_id'], Withdraw::KEEP['kg_auction2_rounds.winner_member_id'], Withdraw::WIPE['kg_auction2_awards']), '새 회원 칸 탈퇴 등록');
echo "auction2 unit: $pass passed, $fail failed\n";
if (($argv[1] ?? '') === '--unit') exit($fail ? 1 : 0);
if (!getenv('KG_DB_DSN')) { echo "SKIP: KG_DB_DSN 없음. DB 시험은 실행하지 않았습니다.\n"; exit(2); }

$db = $connect(); $cfg = $config(); $secret = bin2hex(random_bytes(32));
$auth = new GuestCookieAuth($db, $secret, $origin);
$app = new App($db, $auth, new KgCouponClient($db, 3), false, $cfg);
$off = new App($db, $auth, new KgCouponClient($db, 3), false, Config::defaults());
$users = []; $ids = [];
$slots = $db->all('SELECT mode,round_id FROM kg_auction2_slots');
$guest = function () use ($auth, $origin, &$users): array {
    [$id, $cookie] = $auth->issue(new Request('POST', '/v1/auth/guest', ['origin' => $origin], ''));
    $u = ['id' => $id, 'cookie' => explode(';', $cookie)[0]]; $users[] = $u; return $u;
};
$req = function ($user, $method, $path, $body = [], $key = null, $target = null) use ($app, $origin): array {
    return ($target ?? $app)->handle(new Request($method, $path, ['origin' => $origin, 'cookie' => $user['cookie'], 'idempotency-key' => $key ?? bin2hex(random_bytes(12))], json_encode($body)));
};
$rooms = function ($u, $target = null) use ($req, &$ids) {
    $r = $req($u, 'GET', '/v1/auction2/rooms', [], null, $target);
    foreach ($r[1]['rooms'] ?? [] as $row) $ids[$row['id']] = true;
    return $r;
};
$newRound = function (string $mode) use ($db, &$ids): string {
    $id = bin2hex(random_bytes(16)); $ids[$id] = true; $now = $db->nowMs();
    $item = $db->one("SELECT id FROM kg_auction_items WHERE status='OPEN' ORDER BY id LIMIT 1");
    if (!$item) throw new RuntimeException('0002/0006 경매 상품 자료가 필요합니다');
    $nonce = bin2hex(random_bytes(32)); $end = $now + 270000;
    $db->run('INSERT INTO kg_auction2_rounds (id,mode,item_id,start_price,win_points,starts_at,window_at,ends_at,latest_at,nonce,commitment) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        [$id, $mode, $item['id'], 100, 300, Db::msToDt($now - 10000), Db::msToDt($now + 240000), Db::msToDt($end), Db::msToDt($now + 300000), $mode === 'candy' ? $nonce : null, $mode === 'candy' ? Auction2::commitment($id, $end, $nonce) : null]);
    $db->run('UPDATE kg_auction2_slots SET round_id=? WHERE mode=?', [$id, $mode]); return $id;
};
$send = fn ($u, $id, $amount, $key = null) => $req($u, 'POST', "/v1/auction2/$id/bid", ['amount' => $amount], $key);
$cool = function () use ($db, &$ids): void {
    foreach (array_keys($ids) as $id) $db->run('UPDATE kg_auction2_bids SET created_at=UTC_TIMESTAMP(3)-INTERVAL 10 SECOND WHERE round_id=?', [$id]);
};
$finish = function ($u, $id) use ($db, $rooms) {
    // 시험용 시계를 마감 뒤로 이동한다. candy 약속값·범위도 같은 원문으로 맞춘다.
    $end = $db->nowMs() - 1; $row = $db->one('SELECT mode,nonce FROM kg_auction2_rounds WHERE id=?', [$id]);
    $db->run('UPDATE kg_auction2_rounds SET ends_at=?,window_at=?,latest_at=?,commitment=? WHERE id=?', [Db::msToDt($end), Db::msToDt($end - 60000), Db::msToDt($end + 1), $row['mode'] === 'candy' ? Auction2::commitment($id, $end, $row['nonce']) : null, $id]);
    return $rooms($u);
};
$race = function (array $jobs) use ($secret): array {
    if (!function_exists('proc_open')) throw new RuntimeException('동시 요청 시험에는 proc_open이 필요합니다');
    $procs = [];
    foreach ($jobs as [$u, $method, $path, $body, $key]) {
        $env = array_merge(getenv(), ['A2_SECRET' => $secret, 'A2_COOKIE' => $u['cookie'], 'A2_METHOD' => $method, 'A2_PATH' => $path, 'A2_BODY' => json_encode($body), 'A2_KEY' => $key]);
        $p = proc_open([PHP_BINARY, __FILE__, '--worker'], [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes, null, $env);
        if (!is_resource($p)) throw new RuntimeException('시험 자식 프로세스를 시작하지 못했습니다');
        fclose($pipes[0]); $procs[] = [$p, $pipes];
    }
    $out = [];
    foreach ($procs as [$p, $pipes]) {
        $raw = stream_get_contents($pipes[1]); $err = stream_get_contents($pipes[2]); fclose($pipes[1]); fclose($pipes[2]);
        if (proc_close($p) !== 0) throw new RuntimeException('시험 자식 프로세스 실패: ' . $err);
        $out[] = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
    }
    return $out;
};
try {
    // 0031은 두 번 실행해도 슬롯/자료를 보존한다.
    $sql = file_get_contents(__DIR__ . '/../../../db/mariadb/0031_auction2.sql');
    $db->pdo->exec($sql); $db->pdo->exec($sql);
    $more = file_get_contents(__DIR__ . '/../../../db/mariadb/0081_auction_types.sql');
    $db->pdo->exec($more); $db->pdo->exec($more);
    $check(count($db->all('SELECT mode FROM kg_auction2_slots')) === 5, 'SQL 재실행');
    $me = $guest(); $you = $guest(); $old = $guest();
    $generated = $rooms($me)[1]['rooms'][2];
    $hiddenRound = $db->one('SELECT * FROM kg_auction2_rounds WHERE id=?', [$generated['id']]);
    $hiddenEnd = Db::dtToMs($hiddenRound['ends_at']);
    $check($hiddenEnd >= Db::dtToMs($hiddenRound['window_at']) && $hiddenEnd < Db::dtToMs($hiddenRound['latest_at'])
        && $generated['commitment'] === Auction2::commitment($hiddenRound['id'], $hiddenEnd, $hiddenRound['nonce']), '서버 생성 깜짝 마감 범위·약속');
    $check($rooms($me, $off)[1]['code'] === 'FEATURE_OFF', '꺼진 GET');
    $check($req($me, 'POST', '/v1/auction2/' . str_repeat('a', 32) . '/bid', ['amount' => 100], null, $off)[1]['code'] === 'FEATURE_OFF', '꺼진 POST');
    $check($app->handle(new Request('GET', '/v1/auction2/rooms', [], ''))[0] === 401, '인증 필수');
    $r = $newRound('sealed');
    $check($send($me, $r, 900)[1]['code'] === 'NICK_REQUIRED', '게스트도 닉네임 필수');
    foreach ([$me, $you, $old] as $i => $u) $check($req($u, 'POST', '/v1/me/nickname', ['nickname' => 'a2' . substr($u['id'], 0, 6)])[0] === 200, '닉네임 등록');
    $check($send($me, $r, 900, '')[1]['code'] === 'IDEMPOTENCY_KEY_REQUIRED', '멱등키 필수');
    $key = bin2hex(random_bytes(12)); $a = $send($me, $r, 900, $key);
    $check($a[0] === 200 && $send($me, $r, 900, $key) === $a, '같은 키 재요청');
    $check($send($me, $r, 800, $key)[1]['code'] === 'IDEMPOTENCY_CONFLICT', '같은 키 다른 금액');
    $check($send($me, $r, 800)[1]['code'] === 'BID_LIMIT', '봉인 한 번');
    $b = $send($you, $r, 500)[1];
    $private = ['top', 'leader', 'leaderMe', 'winner', 'endsAt', 'reveal', 'bids', 'hint', 'unique'];
    $check($b['myAmounts'] === [500] && $b['participantCount'] === 2 && !array_intersect($private, array_keys($b)), '봉인 POST 비공개');
    $live = $rooms($you)[1]['rooms'][0];
    $check($live['id'] === $r && $live['myAmounts'] === [500] && !array_intersect($private, array_keys($live)), '봉인 GET에 남의 금액 없음');
    $check((int) $db->one('SELECT balance FROM kg_reward_wallets WHERE user_id=?', [$me['id']])['balance'] === 0, '입찰 무료');
    $cool(); $finish($me, $r); $rooms($me);
    $result = $db->one('SELECT * FROM kg_auction2_rounds WHERE id=?', [$r]);
    $check($result['winner_member_id'] === $me['id'] && (int) $result['win_price'] === 500 && (int) $result['awarded_points'] === 300, '봉인 정산');
    $check((int) $db->one('SELECT COUNT(*) n FROM kg_reward_ledger WHERE user_id=? AND source_key=?', [$me['id'], "auction2:$r"])['n'] === 1, '재조회 중복 적립 없음');
    $check($send($you, $r, 1000)[1]['code'] === 'BID_ENDED', '마감 입찰 차단');

    $u = $newRound('unique'); $cool();
    $check($send($me, $u, 10)[0] === 200 && $send($you, $u, 10)[0] === 200, '겹친 금액 접수');
    $hidden = $send($me, $u, 20)[1];
    $check(!array_intersect($private, array_keys($hidden)) && $hidden['myAmounts'] === [10, 20], '겹침 힌트 없음');
    $db->run('UPDATE kg_auction2_bids SET created_at=UTC_TIMESTAMP(3) WHERE round_id=?', [$u]); // 느린 컴퓨터에서도 같은 1초 안으로 본다
    $check($send($me, $u, 30)[1]['code'] === 'BID_RATE', '초당 두 번 제한');
    $cool(); $check($send($me, $u, 10)[1]['code'] === 'BID_DUPLICATE', '자기 중복 금액 거절');
    foreach ([30, 40] as $amount) $check($send($me, $u, $amount)[0] === 200, '네 번째까지 접수');
    $cool();
    $jobs = []; foreach ([50, 60] as $amount) $jobs[] = [$me, 'POST', "/v1/auction2/$u/bid", ['amount' => $amount], bin2hex(random_bytes(12))];
    $out = $race($jobs); $statuses = array_column($out, 0); sort($statuses);
    $check($statuses === [200, 409] && (int) $db->one('SELECT COUNT(*) n FROM kg_auction2_bids WHERE round_id=? AND member_id=?', [$u, $me['id']])['n'] === 5, '동시 다섯 번째 입찰 한 번만');
    $cool(); $finish($me, $u);
    $check((int) $db->one('SELECT awarded_points FROM kg_auction2_rounds WHERE id=?', [$u])['awarded_points'] === 0, '방식 합쳐 하루 한 번');
    $check((int) $db->one('SELECT value FROM kg_daily_reward_counters WHERE user_id=? AND kst_date=? AND counter=?', [$me['id'], Db::kstDay($db->nowMs()), 'earn_auction'])['value'] === 300, 'Ledger 경매 상한 분류');

    $c = $newRound('candy'); $cool(); $cv = $send($you, $c, 100)[1];
    $check(isset($cv['commitment']) && !array_intersect(['endsAt', 'reveal', 'nonce'], array_keys($cv)) && $cv['top'] === 100, '깜짝 마감 공개 범위');
    $check($send($you, $c, 200)[1]['code'] === 'BID_LEADING', '선두 연속 입찰 차단');
    $check($send($me, $c, 100)[1]['code'] === 'BAD_AMOUNT', '금액 올리기 필수');
    $key = bin2hex(random_bytes(12));
    $out = $race(array_fill(0, 2, [$old, 'POST', "/v1/auction2/$c/bid", ['amount' => 200], $key]));
    $check($out[0][0] === 200 && $out[0] === $out[1] && (int) $db->one('SELECT COUNT(*) n FROM kg_auction2_bids WHERE round_id=?', [$c])['n'] === 2, '동시 멱등 요청 한 번만 입찰');
    $cool(); $end = $db->nowMs() - 1; $row = $db->one('SELECT nonce FROM kg_auction2_rounds WHERE id=?', [$c]);
    $commit = Auction2::commitment($c, $end, $row['nonce']);
    $db->run('UPDATE kg_auction2_rounds SET ends_at=?,window_at=?,latest_at=?,commitment=? WHERE id=?', [Db::msToDt($end), Db::msToDt($end - 60000), Db::msToDt($end + 1), $commit, $c]);
    $out = $race(array_fill(0, 2, [$you, 'GET', '/v1/auction2/rooms', [], bin2hex(random_bytes(12))]));
    foreach ($out as $answer) foreach ($answer[1]['rooms'] ?? [] as $rr) $ids[$rr['id']] = true;
    $check($out[0][0] === 200 && $out[1][0] === 200 && $out[0][1]['rooms'][2]['id'] === $out[1][1]['rooms'][2]['id'], '동시 조회 새 회차 하나');
    $past = $out[0][1]['history']['candy'][0];
    $check($past['commitment'] === $commit && Auction2::commitment($past['id'], $past['reveal']['endMs'], $past['reveal']['nonce']) === $commit, '마감 원문 확인');
    $check((int) $db->one('SELECT COUNT(*) n FROM kg_reward_ledger WHERE source_key=?', ["auction2:$c"])['n'] === 1, '동시 정산 보상 한 번');

    // 역경매: 조금씩 내리고 가장 낮은 값이 이긴다. 끝나기 전에는 마감 시각을 알리지 않는다.
    $q = $newRound('reverse'); $db->run('UPDATE kg_auction2_rounds SET start_price=10000 WHERE id=?', [$q]); $cool();
    $v = $send($you, $q, 9500)[1];
    $check($v['top'] === 9500 && $v['drop'] === 500 && $v['leaderMe'] === true && !isset($v['endsAt'], $v['reveal']), '역경매 첫 값');
    $check($send($you, $q, 9400)[1]['code'] === 'BID_LEADING' && $send($me, $q, 9500)[1]['code'] === 'BAD_AMOUNT' && $send($me, $q, 8900)[1]['code'] === 'BAD_AMOUNT', '역경매 연속·같은 값·너무 큰 폭 거절');
    $check($send($me, $q, 9000)[1]['top'] === 9000, '역경매 더 낮은 값');
    $cool(); $finish($you, $q); $row = $db->one('SELECT * FROM kg_auction2_rounds WHERE id=?', [$q]);
    $check($row['winner_member_id'] === $me['id'] && (int) $row['win_price'] === 9000, '역경매 낙찰');

    // 버티기: 모이기 → 단계마다 누르기 → 한 명 남으면 끝. 시험용으로 모이기 끝 시각과 입찰 시각을 함께 옮긴다.
    $j = $newRound('japan'); $shift = function (int $ms) use ($db, $j): void { $db->run('UPDATE kg_auction2_rounds SET window_at=? WHERE id=?', [Db::msToDt($db->nowMs() - $ms), $j]); };
    $check($send($you, $j, 100)[1]['meIn'] === true && $send($me, $j, 100)[1]['alive'] === 2, '버티기 모이기');
    $check($send($you, $j, 100)[1]['code'] === 'BID_DUPLICATE' && $send($you, $j, 200)[1]['code'] === 'BID_STAGE', '버티기 같은 단계 두 번·앞선 단계 거절');
    $shift(1000);
    $check($send($old, $j, 200)[1]['code'] === 'BID_OUT', '버티기 늦게 온 사람 거절');
    $check($send($me, $j, 200)[1]['pressed'] === true, '버티기 1단계');
    $shift(Auction2::STAGE_MS + 1000); $check($send($you, $j, 300)[1]['code'] === 'BID_ENDED', '버티기 끝난 뒤 거절');
    $rooms($you); $row = $db->one('SELECT * FROM kg_auction2_rounds WHERE id=?', [$j]);
    $check($row['status'] === 'ended' && $row['winner_member_id'] === $me['id'] && (int) $row['win_price'] === 200 && Db::dtToMs($row['ends_at']) === Db::dtToMs($row['window_at']) + Auction2::STAGE_MS, '버티기 낙찰과 끝난 시각');

    // 상한으로 일부만 적립돼도 그날 보상 기회는 한 번이다.
    $capApp = new App($db, $auth, new KgCouponClient($db, 3), false, $config(['daily' => ['total' => 12, 'caps' => ['auction' => 7]]]));
    $r = $newRound('sealed'); $cool(); $send($you, $r, 100); $cool();
    $db->run('UPDATE kg_auction2_rounds SET ends_at=? WHERE id=?', [Db::msToDt($db->nowMs() - 1), $r]);
    $rooms($you, $capApp);
    $check((int) $db->one('SELECT awarded_points FROM kg_auction2_rounds WHERE id=?', [$r])['awarded_points'] === 7, '일일 전체·분류 상한 중 작은 값');
    // 일일 기록의 날짜가 어제면 오늘 한 번 가능하다.
    $db->run('UPDATE kg_auction2_awards SET kst_date=DATE_SUB(kst_date, INTERVAL 1 DAY) WHERE user_id=?', [$you['id']]);
    $r = $newRound('sealed'); $cool(); $send($you, $r, 100); $cool(); $finish($you, $r);
    $check((int) $db->one('SELECT awarded_points FROM kg_auction2_rounds WHERE id=?', [$r])['awarded_points'] === 300, '다음 KST 날짜 보상 가능');

    $r = $newRound('sealed'); $cool(); $send($old, $r, 200);
    $db->tx(fn () => $app->link->mergeInto($old['id'], $me['id'], '이색 경매 시험 합침'));
    $check($db->one('SELECT member_id FROM kg_auction2_bids WHERE round_id=?', [$r])['member_id'] === $me['id'] && $send($me, $r, 300)[1]['code'] === 'BID_LIMIT', '합친 계정 입찰 횟수 유지');
    $check((int) $db->one('SELECT COUNT(*) n FROM kg_auction2_awards WHERE user_id=?', [$old['id']])['n'] === 0, '옛 계정 보상 기록 이동');
    $check($req($me, 'POST', '/v1/me/withdraw', ['confirm' => '탈퇴', 'check' => true])[0] === 200, '탈퇴 사전 확인');
    $check(!$db->one('SELECT 1 FROM kg_leave_reasons'), '확인만 할 때는 이유를 적지 않는다');
    $check($req($me, 'POST', '/v1/me/withdraw', ['confirm' => '탈퇴', 'why' => 'noisy', 'note' => "알림이 많아요 010-1234-5678 a@b.kr"])[0] === 200, '탈퇴 성공');
    $left = Kkb\Services\Withdraw::reasons($db); $check((array) $left['counts'] === ['noisy' => 1] && $left['notes'][0]['note'] === '알림이 많아요 *** ***', '탈퇴 이유는 번호와 연락처 없이 남는다');
    $check($db->one('SELECT member_id FROM kg_auction2_bids WHERE round_id=?', [$r])['member_id'] === null, '입찰 익명화');
    $check((int) $db->one('SELECT COUNT(*) n FROM kg_auction2_rounds WHERE winner_member_id IN (?,?)', [$me['id'], $old['id']])['n'] === 0, '낙찰자 번호 제거');
    $check((int) $db->one('SELECT COUNT(*) n FROM kg_auction2_awards WHERE user_id IN (?,?)', [$me['id'], $old['id']])['n'] === 0, '보상 회원 번호 제거');
    $cool(); $finish($you, $r);
    $check((int) $db->one('SELECT awarded_points FROM kg_auction2_rounds WHERE id=?', [$r])['awarded_points'] === 0, '탈퇴 뒤 적립 없음');
    for ($i = 0; $i < 6; $i++) { $r = $newRound('sealed'); $finish($you, $r); }
    $check(count($rooms($you)[1]['history']['sealed']) === 5, '최근 다섯 회차');
} finally {
    foreach ($slots as $s) $db->run('UPDATE kg_auction2_slots SET round_id=? WHERE mode=?', [$s['round_id'], $s['mode']]);
    foreach (array_keys($ids) as $id) {
        $db->run('DELETE FROM kg_auction2_awards WHERE round_id=?', [$id]);
        $db->run('DELETE FROM kg_auction2_bids WHERE round_id=?', [$id]);
        $db->run('DELETE FROM kg_auction2_rounds WHERE id=?', [$id]);
    }
    foreach ($users as $user) (new Withdraw($db))->run($user['id'], ['confirm' => '탈퇴']);
}
echo "auction2 total: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
