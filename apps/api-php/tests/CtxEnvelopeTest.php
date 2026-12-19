<?php
declare(strict_types=1);
// --unit: DB 없는 규칙 시험. 기본: run-api.sh가 준비한 DB로 통합 시험.
require __DIR__ . '/../src/autoload.php';

use Kkb\App;
use Kkb\Auth\GuestCookieAuth;
use Kkb\Config;
use Kkb\Coupons\KgCouponClient;
use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Http\Request;
use Kkb\Ledger;
use Kkb\Services\ContextCards;
use Kkb\Services\Envelopes;

$origin = 'https://example.invalid';
$connect = fn () => new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$makeApp = fn (Db $db, Config $cfg) => new App($db, new GuestCookieAuth($db, str_repeat('t', 40), $origin, '/', true), new KgCouponClient($db, 3), false, $cfg);

if (($argv[1] ?? '') === '--worker') {
    $db = $connect(); $app = $makeApp($db, Config::load($db));
    echo "READY\n"; flush();
    $r = json_decode((string) fgets(STDIN), true, 16, JSON_THROW_ON_ERROR);
    echo json_encode($app->handle(new Request($r['method'], $r['path'], $r['headers'], $r['body'])), JSON_THROW_ON_ERROR);
    exit;
}

$pass = 0; $fail = 0;
$check = function (bool $ok, string $name) use (&$pass, &$fail): void { if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; } };
$reject = function (callable $fn, string $code) use ($check): void {
    try { $fn(); $check(false, $code); } catch (ApiError $e) { $check($e->codeName === $code, $code); }
};
$now = 1_800_000_000_000;
$card = ['id' => 'food', 'kind' => 'info', 'topic' => 'food', 'words' => ['돈가스', '돈가스', ' TONKATSU ', 'x'], 'title' => '매장', 'route' => '#/stores?q=돈가스'];
$entry = ContextCards::entry($card, $now);
$check($entry['words'] === ['돈가스', 'tonkatsu'] && $entry['weight'] === 1, '카드 단어 정리');
foreach (['#/g/abc-1', '#/store/shop-1', '#/live', '#/events?q=영화'] as $route) $check(ContextCards::entry(array_replace($card, ['route' => $route]), $now) !== null, '허용 경로');
foreach (['https://example.invalid', '#/admin', '#/stores?q=a&next=b', '#/stores?q=a#b', '#/g/ABC', '#/live/extra'] as $route) $check(ContextCards::entry(array_replace($card, ['route' => $route]), $now) === null, '금지 경로');
foreach (['kind' => 'other', 'topic' => 'bad topic', 'id' => 'UPPER', 'words' => ['x'], 'title' => ' ', 'until' => $now] as $k => $v) $check(ContextCards::entry(array_replace($card, [$k => $v]), $now) === null, '카드 검사 ' . $k);
$r = ['id' => 'food', 'day' => Db::kstDay($now - 86_400_000), 'shown' => 1, 'clicked' => 0];
$check(ContextCards::rows(['rows' => [$r]], ['food'], $now) === [$r], '어제 집계');
$reject(fn () => ContextCards::rows(['rows' => [array_replace($r, ['day' => Db::kstDay($now)])]], ['food'], $now), 'BAD_DAY');
$check(ContextCards::rows(['rows' => [array_replace($r, ['clicked' => 300])]], ['food'], $now)[0]['clicked'] === 30, '클릭 30으로 자름');
$reject(fn () => ContextCards::rows(['rows' => [array_replace($r, ['shown' => 20]), array_replace($r, ['id' => 'movie', 'shown' => 11])]], ['food', 'movie'], $now), 'BAD_COUNT');
$check(array_sum(array_column(ContextCards::rows(['rows' => [array_replace($r, ['clicked' => 25]), array_replace($r, ['id' => 'movie', 'clicked' => 20])]], ['food', 'movie'], $now), 'clicked')) === 30, '클릭 합계 30');
$check(count(ContextCards::rows(['rows' => [array_replace($r, ['day' => Db::kstDay($now - 86_400_000)])]], ['food'], $now)) === 1, '어제 집계');
foreach (['text', 'room', 'peer', 'message'] as $key) {
    $reject(fn () => ContextCards::rows(['rows' => [$r], $key => 'x'], ['food'], $now), 'UNKNOWN_FIELD');
    $reject(fn () => ContextCards::rows(['rows' => [$r + [$key => 'x']]], ['food'], $now), 'UNKNOWN_FIELD');
}
foreach ([-1, 31, 1.5, '1', true, null] as $n) $reject(fn () => ContextCards::rows(['rows' => [array_replace($r, ['shown' => $n])]], ['food'], $now), 'BAD_COUNT');
$reject(fn () => ContextCards::rows(['rows' => [array_replace($r, ['day' => Db::kstDay($now - 2 * 86_400_000)])]], ['food'], $now), 'BAD_DAY');
$reject(fn () => ContextCards::rows(['rows' => [array_replace($r, ['day' => Db::kstDay($now + 86_400_000)])]], ['food'], $now), 'BAD_DAY');
$reject(fn () => ContextCards::rows(['rows' => [$r]], [], $now), 'BAD_CARD');
$reject(fn () => ContextCards::rows(['rows' => [$r, $r]], ['food'], $now), 'DUPLICATE_ROW');
$reject(fn () => ContextCards::rows(['rows' => array_fill(0, 101, $r)], ['food'], $now), 'BAD_ROWS');
$check(Envelopes::split(['total' => 101, 'count' => 3]) === ['total' => 99, 'count' => 3, 'each' => 33, 'memo' => '포인트 봉투'], '나머지는 차감하지 않음');
$check(Envelopes::split(['total' => 1000, 'count' => 20])['each'] === 50, '최대 인원');
$check(Envelopes::split(['total' => 100, 'count' => 2, 'memo' => '0'])['memo'] === '0', '숫자 이름 보존');
$reject(fn () => Envelopes::split(['total' => 100, 'count' => 2, 'memo' => null]), 'BAD_MEMO');
foreach ([99, 1001, '100', 100.0] as $total) $reject(fn () => Envelopes::split(['total' => $total, 'count' => 2]), 'BAD_AMOUNT');
foreach ([1, 21, 11, '2'] as $count) $reject(fn () => Envelopes::split(['total' => 100, 'count' => $count]), 'BAD_COUNT');
$reject(fn () => Envelopes::split(['total' => 100, 'count' => 2, 'random' => true]), 'UNKNOWN_FIELD');
$check(Config::defaults()->get('features.envelope') === false, '봉투 기본 꺼짐');
echo "ctx-envelope unit: $pass passed, $fail failed\n";
if (($argv[1] ?? '') === '--unit') exit($fail ? 1 : 0);
if (!getenv('KG_DB_DSN')) { echo "SKIP: KG_DB_DSN 없음. DB 통합 시험을 실행하지 않았습니다.\n"; exit(2); }

$db = $connect();
$db->run("INSERT IGNORE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('policy', '{}', 'v14')"); // ApiTest 뒤에는 이 줄이 없다. 빈 값은 기본 정책과 같다
$savedPolicy = $db->one("SELECT config_value FROM kg_app_config WHERE config_key = 'policy'")['config_value'];
$policy = json_decode($savedPolicy, true, 512, JSON_THROW_ON_ERROR);
$policy['features']['envelope'] = 1; $policy['features']['gift'] = 1; $policy['rateLimitPerMinute'] = 100000;
$db->run("UPDATE kg_app_config SET config_value = ? WHERE config_key = 'policy'", [json_encode($policy)]);
try {
    $cfg = Config::load($db); $app = $makeApp($db, $cfg); $off = $makeApp($db, Config::defaults()); $ledger = new Ledger($db, $cfg);
    $users = []; $funded = 0; $seq = 0; $prefix = bin2hex(random_bytes(4));
    $user = function (bool $verified = true, int $points = 20000) use ($app, $db, $origin, $ledger, &$users, &$funded, &$seq, $prefix): array {
        $tag = $prefix . ++$seq;
        [$status, $g, $h] = $app->handle(new Request('POST', '/v1/auth/guest', ['origin' => $origin, 'x-test-ip' => $tag], ''));
        if ($status !== 200) throw new RuntimeException('시험 회원 생성 실패');
        preg_match('/kg_sid=([^;]+)/', $h['Set-Cookie'], $m);
        $uid = $g['userId']; $nick = '봉투' . $tag;
        $db->tx(fn () => $ledger->credit($uid, $points, '시험', 'admin:ctx-seed'));
        $db->run('UPDATE kg_reward_wallets SET nickname = ? WHERE user_id = ?', [$nick, $uid]);
        if ($verified) $db->run("UPDATE kg_accounts SET kind = 'KAKKABA', created_at = UTC_TIMESTAMP() - INTERVAL 30 DAY WHERE user_id = ?", [$uid]);
        $u = ['id' => $uid, 'nick' => $nick, 'h' => ['cookie' => 'kg_sid=' . $m[1], 'origin' => $origin]];
        $users[] = $u; $funded += $points;
        return $u;
    };
    $req = fn (array $u, string $method, string $path, array $body = [], ?string $key = null, ?App $target = null) => ($target ?? $app)->handle(
        new Request($method, $path, $u['h'] + ['idempotency-key' => $key ?? bin2hex(random_bytes(12))], json_encode($body ?: new stdClass())));
    $balance = fn (array $u) => (int) $db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$u['id']])['balance'];
    $assets = function () use ($db, &$users): int {
        $sum = 0;
        foreach ($users as $u) {
            $sum += (int) $db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$u['id']])['balance'];
            $sum += (int) $db->one('SELECT COALESCE(SUM(amount - opened * each_amount - refund_amount),0) n FROM kg_envelopes WHERE from_user = ?', [$u['id']])['n'];
        }
        return $sum;
    };
    $create = function (array $u, int $total = 100, int $count = 2) use ($req): array {
        [$c, $body] = $req($u, 'POST', '/v1/envelopes', ['total' => $total, 'count' => $count]);
        if ($c !== 200) throw new RuntimeException('봉투 생성 실패: ' . json_encode($body));
        return $body;
    };
    $expire = fn (string $id) => $db->run('UPDATE kg_envelopes SET expires_at = UTC_TIMESTAMP(3) - INTERVAL 1 SECOND WHERE id = ?', [$id]);
    $a = $user(); $b = $user(); $c = $user(); $guest = $user(false);
    $check($req($a, 'GET', '/v1/features', [], null, $off)[1]['envelope'] === false, '공개 스위치 기본 꺼짐');
    $check($req($a, 'POST', '/v1/envelopes', ['total' => 100, 'count' => 2], null, $off)[1]['code'] === 'FEATURE_OFF', '꺼진 생성 거절');
    foreach (['/v1/envelopes', '/v1/ctx/impressions'] as $path) {
        $check($app->handle(new Request('POST', $path, ['origin' => $origin], '{}'))[0] === 401, '로그인 필요');
        $check($app->handle(new Request('POST', $path, $a['h'], '{}'))[1]['code'] === 'IDEMPOTENCY_KEY_REQUIRED', '멱등키 필요');
    }
    $check($req($guest, 'POST', '/v1/envelopes', ['total' => 100, 'count' => 2])[1]['code'] === 'VERIFY_FIRST', '연결 없는 회원 송신 차단');
    $db->run('UPDATE kg_accounts SET created_at = UTC_TIMESTAMP() WHERE user_id = ?', [$guest['id']]);
    $db->run("UPDATE kg_accounts SET kind = 'KAKKABA' WHERE user_id = ?", [$guest['id']]);
    $check($req($guest, 'POST', '/v1/envelopes', ['total' => 100, 'count' => 2])[1]['code'] === 'TOO_NEW', '가입 7일 제한');
    $db->run("UPDATE kg_accounts SET kind = 'GUEST' WHERE user_id = ?", [$guest['id']]);
    $key = bin2hex(random_bytes(12)); $body = ['total' => 101, 'count' => 3];
    $before = $balance($a);
    [$code, $env] = $req($a, 'POST', '/v1/envelopes', $body, $key); $id = $env['id']; $path = "/v1/envelopes/$id";
    $check($code === 200 && $env['total'] === 99 && $balance($a) === $before - 99, '생성 정액·나머지');
    $check($req($a, 'POST', '/v1/envelopes', $body, $key)[1] === $env && $balance($a) === $before - 99, '생성 재시도 한 번 차감');
    $check($req($a, 'POST', '/v1/envelopes', ['total' => 200, 'count' => 2], $key)[1]['code'] === 'IDEMPOTENCY_CONFLICT', '멱등키 다른 본문');
    $check($req($a, 'POST', '/v1/envelopes', $body, $key, $off)[1]['code'] === 'FEATURE_OFF', '꺼지면 저장 응답도 차단');
    $check($req($a, 'POST', "$path/open")[1]['code'] === 'SELF_GIFT', '보낸 사람 열기 차단');
    $check($req($guest, 'POST', "$path/open")[1]['code'] === 'VERIFY_FIRST', '연결 없는 회원 수신 차단');
    $check($app->handle(new Request('GET', $path, [], ''))[0] === 401, '조회 인증');
    $openKey = bin2hex(random_bytes(12));
    [$code, $opened] = $req($b, 'POST', "$path/open", [], $openKey);
    $check($code === 200 && $opened['received'] === 33 && $opened['left'] === 2, '정상 열기');
    $check($req($b, 'POST', "$path/open", [], $openKey)[1] === $opened, '열기 같은 키 재시도');
    $check($req($b, 'POST', "$path/open")[1]['code'] === 'ALREADY_OPENED', '새 키로 두 번 열기 차단');
    $check($assets() === $funded, '봉투 생성·열기 후 지갑과 보관액 총합 보존');
    $expire($id); $before = $balance($a);
    $check($req($c, 'POST', "$path/open", [], null, $off)[1]['code'] === 'FEATURE_OFF' && $balance($a) === $before + 66, '꺼진 열기에도 만료 환불');
    $check($req($a, 'GET', $path, [], null, $off)[1]['code'] === 'FEATURE_OFF' && $balance($a) === $before + 66, '꺼진 조회 환불 중복 없음');
    $check($req($c, 'POST', "$path/open")[1]['code'] === 'ENVELOPE_EXPIRED', '만료 열기 차단');
    $check($req($a, 'GET', $path)[1]['refund'] === 66 && $assets() === $funded, '환불 상태·총합 보존');
    $check((int) $db->one('SELECT COUNT(*) n FROM kg_reward_ledger WHERE user_id = ? AND source_key = ?', [$a['id'], "pgift:envelope-refund:$id"])['n'] === 1, '환불 원장 정확히 한 번');
    $emptyFunds = $user(true, 0);
    $check($req($emptyFunds, 'POST', '/v1/envelopes', ['total' => 100, 'count' => 2])[1]['code'] === 'INSUFFICIENT_POINTS', '잔액 부족');

    // 송신 한도는 두 기능을 번갈아 써도 같다.
    $sender = $user();
    $req($sender, 'POST', '/v1/gifts', ['to' => $b['nick'], 'amount' => 1000]);
    $create($sender, 1000); $create($sender, 1000);
    $check($req($sender, 'POST', '/v1/gifts', ['to' => $b['nick'], 'amount' => 100])[1]['code'] === 'GIFT_DAY_LIMIT', '봉투 다음 선물 합산 한도');
    $check($req($sender, 'POST', '/v1/envelopes', ['total' => 100, 'count' => 2])[1]['code'] === 'GIFT_DAY_LIMIT', '선물 다음 봉투 합산 한도');
    $monthly = $user(); $receiver = $user(); $monthlyIds = [];
    $fixed = (int) strtotime('2026-06-20 UTC') * 1000;
    for ($i = 0; $i < 10; $i++) {
        if ($i % 2 === 0) {
            $e = $create($monthly, 1000); $monthlyIds[] = $e['id'];
            $db->run('UPDATE kg_envelopes SET created_at = ? WHERE id = ?', ['2026-06-01 00:00:00.000', $e['id']]);
        } else {
            [$status, $g] = $req($monthly, 'POST', '/v1/gifts', ['to' => $receiver['nick'], 'amount' => 1000]);
            $check($status === 200, '월 한도 선물 준비');
            $db->run('UPDATE kg_gifts SET created_at = ? WHERE id = ?', ['2026-06-01 00:00:00.000', $g['id']]);
        }
    }
    $reject(fn () => $db->tx(function () use ($ledger, $monthly, $app, $fixed) { $ledger->lockWallet($monthly['id']); $app->social->checkSendLimits($monthly['id'], 100, $fixed); }), 'GIFT_MONTH_LIMIT');
    foreach ($monthlyIds as $eid) { $expire($eid); $req($monthly, 'GET', "/v1/envelopes/$eid"); }
    $reject(fn () => $db->tx(function () use ($ledger, $monthly, $app, $fixed) { $ledger->lockWallet($monthly['id']); $app->social->checkSendLimits($monthly['id'], 100, $fixed); }), 'GIFT_MONTH_LIMIT');

    $receiver = $user();
    for ($i = 0; $i < 5; $i++) { $giver = $user(); $req($giver, 'POST', '/v1/gifts', ['to' => $receiver['nick'], 'amount' => 1000]); }
    $giver = $user(); $e = $create($giver);
    $check($req($receiver, 'POST', '/v1/envelopes/' . $e['id'] . '/open')[1]['code'] === 'RECEIVE_LIMIT', '선물 수신 후 봉투 수신 합산');
    $receiver2 = $user();
    for ($i = 0; $i < 10; $i++) {
        $giver = $user(); $e = $create($giver, 1000);
        $check($req($receiver2, 'POST', '/v1/envelopes/' . $e['id'] . '/open')[0] === 200, '수신 한도 봉투 준비');
    }
    $check($req($giver, 'POST', '/v1/gifts', ['to' => $receiver2['nick'], 'amount' => 100])[1]['code'] === 'RECEIVE_LIMIT', '봉투 수신 후 선물 수신 합산');

    // 별도 PHP 프로세스 둘을 준비한 뒤 동시에 요청을 시작한다.
    $parallel = function (array $requests): array {
        $workers = [];
        try {
            foreach ($requests as $r) {
                $p = proc_open([PHP_BINARY, __FILE__, '--worker'], [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
                if (!is_resource($p)) throw new RuntimeException('동시 시험 프로세스 시작 실패');
                $workers[] = [$p, $pipes];
            }
            foreach ($workers as [$p, $pipes]) {
                stream_set_timeout($pipes[1], 30);
                if (trim((string) fgets($pipes[1])) !== 'READY') throw new RuntimeException('동시 시험 준비 실패');
            }
            foreach ($workers as $i => [$p, $pipes]) { fwrite($pipes[0], json_encode($requests[$i]) . "\n"); fclose($pipes[0]); }
            $out = [];
            foreach ($workers as [$p, $pipes]) {
                $raw = stream_get_contents($pipes[1]);
                $out[] = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
            }
            return $out;
        } finally {
            foreach ($workers as [$p, $pipes]) {
                foreach ($pipes as $pipe) if (is_resource($pipe)) fclose($pipe);
                if (proc_get_status($p)['running']) proc_terminate($p);
                proc_close($p);
            }
        }
    };
    $wire = fn (array $u, string $path, array $body = [], ?string $key = null) => ['method' => 'POST', 'path' => $path,
        'headers' => $u['h'] + ['idempotency-key' => $key ?? bin2hex(random_bytes(12))], 'body' => json_encode($body ?: new stdClass())];
    $giver = $user(); $x = $user(); $y = $user(); $z = $user();
    $e = $create($giver, 100); $path = '/v1/envelopes/' . $e['id'] . '/open';
    $req($x, 'POST', $path);
    $responses = $parallel([$wire($y, $path), $wire($z, $path)]);
    $codes = array_column($responses, 0); sort($codes);
    $check($codes === [200, 409] && in_array('ENVELOPE_EMPTY', array_column(array_column($responses, 1), 'code'), true), '마지막 몫 동시 열기 한 명만 성공');
    $check((int) $db->one('SELECT SUM(amount) n FROM kg_envelope_opens WHERE envelope_id = ?', [$e['id']])['n'] === 100, '동시 열기 총액 초과 없음');
    $key = bin2hex(random_bytes(12)); $before = $balance($giver);
    $wireCreate = $wire($giver, '/v1/envelopes', ['total' => 100, 'count' => 2], $key);
    $responses = $parallel([$wireCreate, $wireCreate]);
    $check($responses[0][0] === 200 && $responses[0] === $responses[1] && $balance($giver) === $before - 100, '동시 같은 생성 키 한 번만 차감');
    $e = $responses[0][1]; $expire($e['id']); $before = $balance($giver);
    $responses = $parallel([$wire($y, '/v1/envelopes/' . $e['id'] . '/open'), $wire($z, '/v1/envelopes/' . $e['id'] . '/open')]);
    $check(array_column($responses, 0) === [409, 409] && $balance($giver) === $before + 100, '동시 만료 요청 환불 한 번');
    $check($assets() === $funded, '동시 열기·환불 전후 총합 보존');

    $giver = $user(); $recipient = $user();
    $create($giver, 1000); $create($giver, 1000);
    $responses = $parallel([$wire($giver, '/v1/envelopes', ['total' => 1000, 'count' => 2]),
        $wire($giver, '/v1/gifts', ['to' => $recipient['nick'], 'amount' => 1000])]);
    $codes = array_column($responses, 0); sort($codes);
    $check($codes === [200, 409] && in_array('GIFT_DAY_LIMIT', array_column(array_column($responses, 1), 'code'), true), '선물·봉투 동시 송신 합산 한도');
    $giver = $user(); $key = bin2hex(random_bytes(12)); $before = $balance($giver);
    $responses = $parallel([$wire($giver, '/v1/envelopes', ['total' => 100, 'count' => 2], $key),
        $wire($giver, '/v1/gifts', ['to' => $recipient['nick'], 'amount' => 100], $key)]);
    $codes = array_column($responses, 0); sort($codes);
    $check($codes === [200, 409] && $balance($giver) === $before - 100
        && in_array('IDEMPOTENCY_CONFLICT', array_column(array_column($responses, 1), 'code'), true), '선물·봉투 같은 키 동시 충돌 한 번 차감');

    [$status, $catalog, $headers] = $app->handle(new Request('GET', '/v1/ctx/catalog', [], ''));
    $check($status === 200 && count($catalog['items']) === 3 && array_unique(array_column($catalog['items'], 'kind')) === ['info'], '공개 정보 카드만 세 개');
    $check($headers['Cache-Control'] === 'public, max-age=86400', '하루 캐시');
    $conditional = $app->handle(new Request('GET', '/v1/ctx/catalog', ['if-none-match' => 'W/' . $headers['ETag']], ''));
    $check($conditional[0] === 304 && $conditional[1] === null && $conditional[2]['ETag'] === $headers['ETag'], 'ETag 304');
    $day = Db::kstDay($db->nowMs() - 86_400_000); $row = ['id' => 'food-donkatsu', 'day' => $day, 'shown' => 10, 'clicked' => 200]; $key = bin2hex(random_bytes(12));
    $had = $db->one('SELECT shown, clicked FROM kg_ctx_impressions WHERE card_id = ? AND kst_date = ?', [$row['id'], $day]) ?? ['shown' => 0, 'clicked' => 0]; // 같은 날 다시 돌려도 되게 늘어난 만큼만 본다
    $check($req($a, 'POST', '/v1/ctx/impressions', ['rows' => [$row]], $key)[1]['accepted'] === 1, '카드 집계 기록');
    $check($req($a, 'POST', '/v1/ctx/impressions', ['rows' => [$row]], $key)[1]['accepted'] === 0, '같은 키도 날짜 중복 0건');
    $check($req($a, 'POST', '/v1/ctx/impressions', ['rows' => [array_replace($row, ['id' => 'movie-week'])]])[1]['accepted'] === 0, '다른 카드도 같은 날짜 중복 0건');
    $check($req($b, 'POST', '/v1/ctx/impressions', ['rows' => [$row]])[1]['accepted'] === 1, '다른 회원 합계에 더함');
    $sum = $db->one('SELECT shown, clicked FROM kg_ctx_impressions WHERE card_id = ? AND kst_date = ?', [$row['id'], $day]);
    $check($sum['shown'] - $had['shown'] === 20 && $sum['clicked'] - $had['clicked'] === 60, '회원 없는 카드 합계·클릭 자름');
    $check(!$db->one('SELECT 1 FROM kg_idempotency WHERE user_id = ? AND idem_key = ?', [$a['id'], $key]), '집계 본문 해시·응답 멱등 저장 없음');
    $cols = array_column($db->all('SHOW COLUMNS FROM kg_ctx_impressions'), 'Field');
    $check(!in_array('user_id', $cols, true) && array_column($db->all('SHOW COLUMNS FROM kg_ctx_sent'), 'Field') === ['user_id', 'kst_date'], '회원과 카드 연결 열 없음');
    $bad = array_replace($row, ['id' => 'movie-week', 'shown' => 21]);
    $check($req($c, 'POST', '/v1/ctx/impressions', ['rows' => [$row, $bad]])[1]['code'] === 'BAD_COUNT', '여러 카드 표시 합산 상한');
    $check(!$db->one('SELECT 1 FROM kg_ctx_sent WHERE user_id = ? AND kst_date = ?', [$c['id'], $day]), '잘못된 묶음 전송 여부도 롤백');
    $check($req($a, 'POST', '/v1/ctx/impressions', ['rows' => [$row + ['room' => '금지']]])[1]['code'] === 'UNKNOWN_FIELD', '대화 정보 거절');
    $check($req($a, 'POST', '/v1/ctx/impressions', ['rows' => [array_replace($row, ['id' => 'unknown'])]])[1]['code'] === 'BAD_CARD', '목록 밖 카드 거절');
    $check($req($a, 'POST', '/v1/ctx/impressions', ['rows' => [array_replace($row, ['day' => '2000-01-01'])]])[1]['code'] === 'BAD_DAY', '오래된 집계 거절');
    $check($req($a, 'POST', '/v1/ctx/impressions', ['rows' => [array_replace($row, ['day' => Db::kstDay($db->nowMs())])]])[1]['code'] === 'BAD_DAY', '오늘 집계 거절');
    $responses = $parallel([$wire($c, '/v1/ctx/impressions', ['rows' => [$row]]), $wire($c, '/v1/ctx/impressions', ['rows' => [$bad]])]);
    $accepted = array_column(array_column($responses, 1), 'accepted'); sort($accepted);
    $check($accepted === [0, 1], '동시 날짜 집계 하나만 기록');

    $sender = $user(); $other = $user();
    $e1 = $create($sender); $e2 = $create($other); $expire($e1['id']); $expire($e2['id']);
    $before = $balance($sender); $otherBefore = $balance($other);
    $check($req($sender, 'GET', '/v1/rewards/summary')[0] === 200 && $balance($sender) === $before + 100 && $balance($other) === $otherBefore, '요약 조회는 자기 봉투만 환불');
    $app->envelopes->refundExpired();
    $check($balance($other) === $otherBefore + 100, '작업자 경로로 조회 없는 봉투 환불');
    $app->envelopes->refundExpired();
    $check($balance($other) === $otherBefore + 100, '자동 환불 중복 없음');

    // 한 회원의 101개 봉투를 원장과 함께 준비한다.
    $batchUser = $user();
    for ($i = 0; $i < 101; $i++) {
        $eid = bin2hex(random_bytes(16));
        $db->tx(function () use ($db, $ledger, $batchUser, $eid) {
            $ledger->credit($batchUser['id'], -100, '시험 봉투', 'pgift:envelope-out:' . $eid);
            $db->run("INSERT INTO kg_envelopes (id, from_user, amount, share_count, each_amount, memo, created_at, expires_at) VALUES (?, ?, 100, 2, 50, '시험', UTC_TIMESTAMP(3), UTC_TIMESTAMP(3) - INTERVAL 1 SECOND)", [$eid, $batchUser['id']]);
        });
    }
    $before = $balance($batchUser);
    $app->envelopes->refundExpired($batchUser['id']);
    $check($balance($batchUser) === $before + 10000, '한 번에 최대 100개');
    $app->envelopes->refundExpired($batchUser['id']);
    $check($balance($batchUser) === $before + 10100, '남은 봉투 다음 실행');

    $sender = $user(); $broken = $create($sender); $good = $create($sender);
    $expire($broken['id']); $expire($good['id']);
    $db->run('UPDATE kg_envelopes SET expires_at = UTC_TIMESTAMP(3) - INTERVAL 2 SECOND, each_amount = 4294967295 WHERE id = ?', [$broken['id']]);
    $before = $balance($sender);
    $check($req($sender, 'GET', '/v1/rewards/summary')[0] === 200 && $balance($sender) === $before + 100, '환불 하나 실패해도 요약·다음 환불 성공');
    $db->run('UPDATE kg_envelopes SET each_amount = 50 WHERE id = ?', [$broken['id']]);
    $app->envelopes->refundExpired($sender['id']);
    $check($assets() === $funded, '전체 시험 포인트 총합 보존');
} finally {
    $db->run("UPDATE kg_app_config SET config_value = ? WHERE config_key = 'policy'", [$savedPolicy]);
}
echo "ctx-envelope total: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
