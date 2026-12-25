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
$check($defaults->get('activity.points') === 30 && $defaults->get('daily.caps.activity') === 50000, '개발용 지급액과 상한(활동 하루 50,000P)');
$fake = (new ReflectionClass(Db::class))->newInstanceWithoutConstructor();
$service = new Activity($fake, $defaults, new Ledger($fake, $defaults));
foreach ([[], ['act'=>'unknown'], ['act'=>'friend','ref'=>null], ['act'=>'friend','ref'=>[]],
    ['act'=>'friend','ref'=>str_repeat('x',15)], ['act'=>'friend','ref'=>str_repeat('a',65)],
    ['act'=>'friend','ref'=>str_repeat('A',16)], ['act'=>'friend','ref'=>str_repeat('a',16)."\n"], ['act' => 'review'], ['act' => []], ['act' => 'talk', 'points' => 999]] as $body) {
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
    $check($status === 200 && count($before['rows']) === 13 && !in_array(true, array_column($before['rows'], 'done'), true), '연결 회원의 초기 목록');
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
    $check($last['credited'] === 30 && $last['balance'] === 330, '기본 하루 제한 없음');
    $earn = fn(array $body) => $request('POST', $body, bin2hex(random_bytes(12)))[1]['credited'];
    $friend = ['act'=>'friend','ref'=>str_repeat('a',64)];
    $check($earn($friend)===30 && $earn($friend)===0, '같은 친구는 한 번만');
    $check($earn(['act'=>'friend','ref'=>str_repeat('b',16)])===30, '다른 친구 추가');
    $check($earn(['act'=>'game'])===30 && $earn(['act'=>'game'])===0, '게임 60초 이내 중복');
    $db->run("UPDATE kg_reward_ledger SET created_at=UTC_TIMESTAMP(3)-INTERVAL 61 SECOND WHERE user_id=? AND source_key LIKE 'activity:repeat:game:%'",[$uid]);
    usleep(2000);
    $check($earn(['act'=>'game'])===30, '60초 뒤 새 게임');
    $done = array_column($request('GET', [], 'unusedkey')[1]['rows'],'done','id');
    $check($done['friend'] && $done['game'], '오늘 완료한 활동 표시');
    $db->run('UPDATE kg_reward_ledger SET created_at=UTC_TIMESTAMP(3)-INTERVAL 2 DAY WHERE user_id=? AND source_key=?',
        [$uid,"activity:$uid:friend:".$friend['ref']]);
    // 회원별 HTTP 요청 한도와 별도로 원장의 영구 중복 방지를 확인한다.
    $activity = new Activity($db,$cfg,new Ledger($db,$cfg));
    $check($db->tx(fn()=>$activity->claim($uid,$friend))['credited']===0,'날짜가 바뀌어도 같은 친구는 한 번만');
    foreach (array_slice($users, 1) as [$other]) {
        $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ['@activity-' . str_replace('-', '', $other) . ':test.invalid', $other]);
    }
    $totalCfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
    (new ReflectionProperty(Config::class, 'values'))->setValue($totalCfg, array_replace_recursive(Config::DEFAULTS,
        ['features' => ['activity' => 1], 'daily' => ['total' => 15]]));
    $totalApp = new App($db, $auth, new KgCouponClient($db, 3), false, $totalCfg);
    [$status, $partial] = $totalApp->handle(new Request('POST', '/v1/activity',
        ['origin' => $origin, 'cookie' => $users[1][1], 'idempotency-key' => bin2hex(random_bytes(12))], '{"act":"talk"}'));
    $check($status === 200 && $partial['credited'] === 30 && $partial['balance'] === 30, '활동은 별도 한도');
    $app->admin->user = 'activity-'.bin2hex(random_bytes(4));
    $pw = bin2hex(random_bytes(16));
    $app->admin->passHash = password_hash($pw, PASSWORD_DEFAULT);
    $app->admin->totpSecret = str_repeat('A',32);
    $app->admin->secret = bin2hex(random_bytes(24));
    $policy = fn($method,$session,$body=[]) => $app->handle(new Request($method,'/v1/admin/activity-policy',
        ['cookie'=>$session,'x-kg-admin'=>'1'],json_encode((object)$body)));
    $check($policy('GET',$cookie)[0]===401 && $policy('POST',$cookie,['points'=>999,'dayCap'=>0])[0]===401, '일반 회원 관리 거절');
    $login=$app->handle(new Request('POST','/v1/admin/login',['x-kg-admin'=>'1'],json_encode([
        'user'=>$app->admin->user,'password'=>$pw,'otp'=>Admin::totp($app->admin->totpSecret,intdiv(time(),30))])));
    $admin=explode(';',$login[2]['Set-Cookie'])[0];
    foreach([[-1,10000],[1001,10000],[1,-1],[1,1000001],[1.5,30000],[1,15000],[1,5000],[1,110000]] as [$p,$lim])
        $check($policy('POST',$admin,['points'=>$p,'dayCap'=>$lim])[0]===422,'정책 범위 검사');
    $saved=$db->one("SELECT * FROM kg_app_config WHERE config_key='policy'");
    try {
        $limits=['points'=>20,'dayCap'=>10000];
        $check($policy('POST',$admin,$limits)[0]===200 && array_intersect_key($policy('GET',$admin)[1],$limits)===$limits,'관리자 정책 저장과 조회'); // 톡 글·광고 값도 함께 돌려준다
        $check((bool)$db->one("SELECT 1 FROM kg_admin_audit WHERE action='policy' AND detail LIKE '%daily.caps.activity%'"),'정책 감사 기록');
        $db->run("UPDATE kg_app_config SET config_value=JSON_SET(config_value,'$.daily.caps.activity',50) WHERE config_key='policy'"); // 한도에 닿는 시험만 작은 값으로(화면에서는 1만 단위만)
        $limited=new Activity($db,Config::load($db),new Ledger($db,Config::load($db)));
        $claim=fn($body)=>$db->tx(fn()=>$limited->claim($users[1][0],$body))['credited'];
        $check($claim($friend)===20 && $claim(['act'=>'game'])===0,'다른 회원 동일 ref 허용과 하루 한도');
        $refused=['act'=>'friend','ref'=>str_repeat('z',16)];
        $check($claim($refused)===0,'한도 초과 시 일회용 활동 미지급');
        $check($policy('POST',$admin,['points'=>1000,'dayCap'=>100000])[0]===200,'정책 최댓값(10만)');
        $newConfig=Config::load($db);
        $raised=new Activity($db,$newConfig,new Ledger($db,$newConfig));
        $check($db->tx(fn()=>$raised->claim($users[1][0],$refused))['credited']===1000,'한도가 늘어나면 미지급 활동 재시도 가능');
    } finally {
        if($saved) $db->run("UPDATE kg_app_config SET config_value=?,policy_version=? WHERE config_key='policy'",[$saved['config_value'],$saved['policy_version']]);
        else $db->run("DELETE FROM kg_app_config WHERE config_key='policy'");
    }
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
