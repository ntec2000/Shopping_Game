<?php
declare(strict_types=1);
// DB 시험은 kg_test 또는 kg_test_로 시작하는 별도 DB에서만 명시적으로 실행한다.
require __DIR__ . '/../src/autoload.php';

use Kkb\{App, Config, Db, Ledger};
use Kkb\Auth\GuestCookieAuth;
use Kkb\Coupons\KgCouponClient;
use Kkb\Http\{ApiError, Request};
use Kkb\Services\{Activity, Admin};

if (($argv[1] ?? '') === '--race') {
    $dsn = (string) getenv('KG_ACTIVITY_TEST_DSN');
    if (getenv('KG_ACTIVITY_TEST_ALLOW_DB') !== '1' || !preg_match('/(?:^|;)dbname=kg_test(?:_[a-z0-9_]+)?(?:;|$)/i', $dsn)) exit(2);
    $db = new Db($dsn, (string) getenv('KG_ACTIVITY_TEST_USER'), (string) getenv('KG_ACTIVITY_TEST_PASS'));
    $cfg = Config::defaults(); $ledger = new Ledger($db, $cfg); $activity = new Activity($db, $cfg, $ledger);
    $out = $db->tx(function () use ($argv, $ledger, $activity) {
        $ledger->lockWallet($argv[2]);
        return $activity->claim($argv[2], ['act' => 'talk']);
    });
    echo $out['credited'];
    exit;
}

$pass = 0; $fail = 0;
$check = function (bool $ok, string $name) use (&$pass, &$fail): void {
    if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; }
};
$defaults = Config::defaults();
$check($defaults->get('features.activity') === 0 && isset(Admin::FEATURES['features.activity']), '기본 비활성과 관리 스위치');
$check($defaults->get('activity.points') === 30 && $defaults->get('daily.caps.activity') === 300, '개발용 지급액과 상한');
$fake = (new ReflectionClass(Db::class))->newInstanceWithoutConstructor();
$service = new Activity($fake, $defaults, new Ledger($fake, $defaults));
foreach ([[], ['act' => 'review'], ['act' => []], ['act' => 'talk', 'points' => 999]] as $body) {
    try { $service->claim('u', $body); $check(false, '잘못된 활동 거부'); }
    catch (ApiError $e) { $check($e->status === 422, '잘못된 활동 거부'); }
}
$check(Db::kstDay((int) (new DateTimeImmutable('2026-12-20T14:59:59Z'))->format('Uv')) === '2026-12-20', 'KST 날짜 경계 전');
$check(Db::kstDay((int) (new DateTimeImmutable('2026-12-20T15:00:00Z'))->format('Uv')) === '2026-12-21', 'KST 날짜 경계 후');
echo "activity unit: $pass passed, $fail failed\n";
if (($argv[1] ?? '') === '--unit') exit($fail ? 1 : 0);

$dsn = (string) getenv('KG_ACTIVITY_TEST_DSN');
if (getenv('KG_ACTIVITY_TEST_ALLOW_DB') !== '1' || !preg_match('/(?:^|;)dbname=kg_test(?:_[a-z0-9_]+)?(?:;|$)/i', $dsn)) {
    echo "SKIP: 명시적으로 허용된 격리 kg_test DB가 없습니다.\n";
    exit(2);
}
$db = new Db($dsn, (string) getenv('KG_ACTIVITY_TEST_USER'), (string) getenv('KG_ACTIVITY_TEST_PASS'));
$cfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
(new ReflectionProperty(Config::class, 'values'))->setValue($cfg, array_replace_recursive(Config::DEFAULTS, ['features' => ['activity' => 1]]));
$origin = 'https://activity-test.invalid';
$auth = new GuestCookieAuth($db, str_repeat('x', 32), $origin);
$app = new App($db, $auth, new KgCouponClient($db, 3), false, $cfg);
$users = [];
try {
    foreach (range(1, 5) as $_) {
        [$uid, $cookie] = $auth->issue(new Request('POST', '/v1/auth/guest', ['origin' => $origin], ''));
        $users[] = [$uid, explode(';', $cookie)[0]];
    }
    [$uid, $cookie] = $users[0];
    $request = fn (string $method, array $body, string $key, ?string $session = null) => $app->handle(new Request(
        $method, '/v1/activity', ['origin' => $origin, 'cookie' => $session ?? $cookie, 'idempotency-key' => $key], json_encode((object) $body, JSON_THROW_ON_ERROR),
    ));
    $check($request('GET', [], 'unusedkey', $users[1][1])[0] === 401, '연결되지 않은 회원 거부');
    $off = new App($db, $auth, new KgCouponClient($db, 3), false, $defaults);
    $check($off->handle(new Request('GET', '/v1/activity', ['origin' => $origin, 'cookie' => $cookie], ''))[0] === 403, '기능 꺼짐');
    $check($app->handle(new Request('GET', '/v1/activity', [], ''))[0] === 401, '로그인 필수');
    $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ['@activity-' . str_replace('-', '', $uid) . ':test.invalid', $uid]);
    [$status, $before] = $request('GET', [], 'unusedkey');
    $check($status === 200 && count($before['rows']) === 11 && !in_array(true, array_column($before['rows'], 'done'), true), '연결 회원의 초기 목록');
    $key = bin2hex(random_bytes(12));
    [$status, $first] = $request('POST', ['act' => 'talk'], $key);
    $check($status === 200 && $first['credited'] === 30 && $first['balance'] === 30, '첫 지급');
    [$status, $replay] = $request('POST', ['act' => 'talk'], $key);
    $check($status === 200 && $replay === $first, '같은 요청 재전송');
    [$status, $again] = $request('POST', ['act' => 'talk'], bin2hex(random_bytes(12)));
    $check($status === 200 && $again['credited'] === 0 && $again['balance'] === 30, '다른 요청의 중복 지급 차단');
    $check($request('POST', ['act' => 'review'], bin2hex(random_bytes(12)))[0] === 422, '후기 활동 차단');
    foreach (['post','comment','answer','market','work','news','ai','card','money','pet'] as $act) {
        [$status, $last] = $request('POST', ['act' => $act], bin2hex(random_bytes(12)));
        $check($status === 200, '활동 요청 처리');
    }
    $check($last['credited'] === 0 && $last['balance'] === 300, '분류 하루 상한');
    foreach (array_slice($users, 1) as [$other]) {
        $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ['@activity-' . str_replace('-', '', $other) . ':test.invalid', $other]);
    }
    $totalCfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
    (new ReflectionProperty(Config::class, 'values'))->setValue($totalCfg, array_replace_recursive(Config::DEFAULTS,
        ['features' => ['activity' => 1], 'daily' => ['total' => 15]]));
    $totalApp = new App($db, $auth, new KgCouponClient($db, 3), false, $totalCfg);
    [$status, $partial] = $totalApp->handle(new Request('POST', '/v1/activity',
        ['origin' => $origin, 'cookie' => $users[1][1], 'idempotency-key' => bin2hex(random_bytes(12))], '{"act":"talk"}'));
    $check($status === 200 && $partial['credited'] === 15 && $partial['balance'] === 15, '전체 하루 상한');
    $zeroCfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
    (new ReflectionProperty(Config::class, 'values'))->setValue($zeroCfg, array_replace_recursive(Config::DEFAULTS,
        ['features' => ['activity' => 1], 'activity' => ['points' => 0]]));
    $zeroApp = new App($db, $auth, new KgCouponClient($db, 3), false, $zeroCfg);
    [$status, $zero] = $zeroApp->handle(new Request('POST', '/v1/activity',
        ['origin' => $origin, 'cookie' => $users[2][1], 'idempotency-key' => bin2hex(random_bytes(12))], '{"act":"talk"}'));
    $check($status === 200 && $zero['credited'] === 0 && $zero['balance'] === 0, '지급액 0');
    $check(!$db->one('SELECT 1 FROM kg_reward_ledger WHERE user_id = ?', [$users[2][0]]), '0원 원장 미생성');
    $rateId = 'act:' . substr(hash('sha256', $users[3][0]), 0, 32);
    $db->run('INSERT INTO kg_rate_limits (user_id, window_start, hits) VALUES (?, ?, 19) ON DUPLICATE KEY UPDATE hits = 19', [$rateId, gmdate('Y-m-d H:i:00')]);
    $lastRate = $request('POST', ['act' => 'talk'], bin2hex(random_bytes(12)), $users[3][1]);
    $check($lastRate[0] === 200 && $request('POST', ['act' => 'talk'], bin2hex(random_bytes(12)), $users[3][1])[0] === 429, '회원별 분당 20회 제한');
    $children = [];
    for ($i = 0; $i < 2; $i++) {
        $proc = proc_open([PHP_BINARY, __FILE__, '--race', $users[4][0]], [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
        if (!is_resource($proc)) throw new RuntimeException('동시 시험 프로세스 시작 실패');
        fclose($pipes[0]); $children[] = [$proc, $pipes];
    }
    $results = [];
    foreach ($children as [$proc, $pipes]) {
        $results[] = stream_get_contents($pipes[1]); $err = stream_get_contents($pipes[2]); fclose($pipes[1]); fclose($pipes[2]);
        $check(proc_close($proc) === 0 && $err === '', '동시 시험 프로세스 종료');
    }
    sort($results);
    $check($results === ['0', '30'], '동시 요청에서 한 번만 지급');
} finally {
    foreach ($users as [$uid]) {
        foreach (['kg_idempotency', 'kg_rate_limits', 'kg_daily_reward_counters', 'kg_reward_ledger', 'kg_reward_wallets', 'kg_matrix_accounts', 'kg_accounts'] as $table) {
            $db->run("DELETE FROM $table WHERE user_id = ?", [$uid]);
        }
        $db->run('DELETE FROM kg_rate_limits WHERE user_id = ?', ['act:' . substr(hash('sha256', $uid), 0, 32)]);
    }
}
echo "activity total: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
