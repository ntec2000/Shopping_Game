<?php
declare(strict_types=1);
// 포인트 규칙: 환영·초대 포인트, 광고는 활동 한도와 따로, 활동 하루 한도, 관리자 '포인트 설정'. kg_test_ 일회용 DB에서만.
require __DIR__ . '/../src/autoload.php';

use Kkb\{Config, Db, Ledger};
use Kkb\Auth\GuestCookieAuth;
use Kkb\Http\{ApiError, Request};
use Kkb\Services\{Extras, Mall, PointsPolicy, Stores};

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
if (!preg_match('/^kg_test_[a-z0-9_]+$/D', (string) $db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('test DB only');
$mk = function (array $over = []) { $c = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor(); (new ReflectionProperty(Config::class, 'values'))->setValue($c, array_replace_recursive(Config::DEFAULTS, $over)); return $c; };
if (($argv[1] ?? '') === '--race') { // 동시 시험: 한 사람이 코드 하나를 넣는다. 출발 시각을 맞춘다
    $c = $mk(['features' => ['talkinvite' => 1]]); $e = new Extras($db, new Ledger($db, $c), $c);
    while (microtime(true) < (float) $argv[4]) usleep(500);
    try { $e->redeem($argv[2], $argv[3]); echo 'OK'; } catch (ApiError $x) { echo $x->codeName; }
    exit(0);
}
$cfg = $mk(['welcome' => ['since' => gmdate('Y-m-d H:i:s', time() - 3600)], 'features' => ['talkinvite' => 1]]); $ledger = new Ledger($db, $cfg); $ex = new Extras($db, $ledger, $cfg);
$pass = 0; $fail = 0; $check = function (bool $ok, string $n) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$code = function (callable $f) { try { $f(); return 'OK'; } catch (ApiError $e) { return $e->codeName; } };
$auth = new GuestCookieAuth($db, str_repeat('p', 40), 'https://talk.test', '/api', true);
$users = [];
$user = function () use ($auth, $db, &$users) { [$uid] = $auth->issue(new Request('POST', '/v1/auth/guest', ['origin' => 'https://talk.test'], '')); $users[] = $uid; $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ['@pr-' . $uid . ':test.invalid', $uid]); return $uid; };
$mx = fn ($u) => '@pr-' . $u . ':test.invalid';
$file = sys_get_temp_dir() . '/kg-points-' . getmypid() . '.json';
$saved = $db->one("SELECT config_value, policy_version FROM kg_app_config WHERE config_key = 'policy'");
try {
    $a = $user(); $b = $user();
    // 기본값
    $check((int) $cfg->get('daily.caps.activity') === 50000 && (int) $cfg->get('kkbcoupon.dayPoints') === 50000 && (int) $cfg->get('kkbcoupon.rate') === 1000 && (int) $cfg->get('welcome.points') === 1000 && (int) $cfg->get('events.hot') === 0, '기본값: 활동 하루 50,000P(사용자 12-23), 할인권 교환 하루 50,000P·1,000P=1,000원권, 환영 1,000P, 두 배 활동 없음');
    // 환영 포인트: 한 번만, 하루 한도에 잘리지 않음
    $check($ex->welcome($a, false)['open'] === true, '받기 전에는 웰컴 게임을 보여 줌');
    $check($ex->welcome($a, true)['credited'] === 1000 && $ex->welcome($a, true)['credited'] === 0 && $ex->welcome($a, false)['got'] === true && $ex->welcome($a, false)['open'] === false, '환영 포인트는 한 사람 한 번');
    $db->run('UPDATE kg_accounts SET created_at = UTC_TIMESTAMP(3) - INTERVAL 40 DAY WHERE user_id = ?', [$b]);
    $check($ex->welcome($b, true)['credited'] === 0, '오래된 회원에게는 저절로 주지 않음');
    $late = $user(); $db->run('UPDATE kg_accounts SET created_at = UTC_TIMESTAMP(3) - INTERVAL 2 HOUR WHERE user_id = ?', [$late]);
    $check($ex->welcome($late, true)['credited'] === 0 && (new Extras($db, $ledger, $mk()))->welcome($user(), true)['credited'] === 0, '스위치를 켜기 전 가입자와 켠 시각이 없을 때는 주지 않음');
    $db->run('UPDATE kg_accounts SET created_at = UTC_TIMESTAMP(3) WHERE user_id = ?', [$b]);
    // 초대: 값과 인원을 설정에서
    $off = new Extras($db, $ledger, $mk());
    $check($code(fn () => $off->redeem($b, $off->invite($a)['code'])) === 'LINK_FIRST' && $off->invite($b)['open'] === false, '톡 회원 초대는 스위치를 켜야');
    $ex2 = new Extras($db, $ledger, $mk(['invite' => ['points' => 700, 'max' => 1], 'features' => ['talkinvite' => 1]]));
    $c = $ex2->invite($a)['code'];
    $check($code(fn () => $ex2->redeem($a, $c)) === 'SELF_INVITE', '자기 코드는 못 넣음');
    $check($ex2->redeem($b, $c)['credited'] === 700 && $code(fn () => $ex2->redeem($b, $c)) !== 'OK', '초대 포인트는 설정값, 한 번만');
    $c3 = $user(); $check($code(fn () => $ex2->redeem($c3, $c)) === 'INVITE_FULL', '초대 인원 한도');
    $check($code(fn () => $ex2->redeem($a, $ex2->invite($b)['code'])) === 'MUTUAL_INVITE', '내가 초대한 친구의 코드는 못 넣음');
    $old = $user(); $db->run('UPDATE kg_accounts SET created_at = UTC_TIMESTAMP(3) - INTERVAL 31 DAY WHERE user_id = ?', [$old]);
    $check($code(fn () => $ex2->redeem($old, $ex2->invite($c3)['code'])) === 'TOO_LATE', '가입 30일 뒤에는 못 넣음');
    $capped = new Ledger($db, $mk(['daily' => ['caps' => ['invite' => 100], 'total' => 100]]));
    $check($capped->credit($c3, 700, '초대', 'invite:t1') === 700, '초대 포인트는 하루 한도에 잘리지 않음');
    // 다시 가입한 계정(talk-api가 back이라고 답함)은 환영·초대 포인트 없음, 물어보지 못하면 나중에
    $rc = $mk(['welcome' => ['since' => gmdate('Y-m-d H:i:s', time() - 3600)], 'features' => ['talkinvite' => 1, 'returncheck' => 1]]);
    $backEx = new Extras($db, $ledger, $rc, fn (string $mx) => true); $downEx = new Extras($db, $ledger, $rc, fn (string $mx) => null);
    $r1 = $user(); $r2 = $user(); $r3 = $user();
    $check($backEx->welcome($r1, true)['credited'] === 0 && $backEx->welcome($r1, false)['open'] === false, '다시 가입한 계정은 환영 포인트 없음');
    $check($code(fn () => $backEx->redeem($r1, $backEx->invite($r2)['code'])) === 'RETURNING', '다시 가입한 계정은 초대 포인트 없음');
    $check($code(fn () => $downEx->welcome($r3, true)) === 'TRY_LATER' && $ex->welcome($r3, false)['got'] === false, '물어보지 못하면 주지 않고 나중에 다시');
    $check((new Extras($db, $ledger, $rc, fn (string $mx) => false))->welcome($r3, true)['credited'] === 1000, '처음 가입한 계정은 그대로 받음');
    // 두 사람이 동시에 서로의 코드를 넣어도 한 쪽만 된다(8쌍)
    $race = new Extras($db, $ledger, $mk(['features' => ['talkinvite' => 1]])); $pairs = []; $kids = []; $go = microtime(true) + 1.5;
    for ($i = 0; $i < 8; $i++) { $x = $user(); $y = $user(); $pairs[] = [$x, $y];
        foreach ([[$x, $race->invite($y)['code']], [$y, $race->invite($x)['code']]] as [$who, $cd]) { $pr = proc_open([PHP_BINARY, __FILE__, '--race', $who, $cd, (string) $go], [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pp); fclose($pp[0]); $kids[] = [$pr, $pp]; } }
    foreach ($kids as [$pr, $pp]) { stream_get_contents($pp[1]); $err = stream_get_contents($pp[2]); fclose($pp[1]); fclose($pp[2]); proc_close($pr); if ($err !== '') echo $err; }
    $both = 0; foreach ($pairs as [$x, $y]) $both += (int) $db->one('SELECT COUNT(*) n FROM kg_invites WHERE (invitee_id = ? AND inviter_id = ?) OR (invitee_id = ? AND inviter_id = ?)', [$x, $y, $y, $x])['n'] === 2 ? 1 : 0;
    $check($both === 0, '동시에 서로 초대해도 한 쪽만 된다');
    // 광고 포인트는 활동 한도와 따로
    $small = new Ledger($db, $mk(['daily' => ['caps' => ['activity' => 50, 'ctxad' => 100]]]));
    $check($small->credit($c3, 50, '활동', 'activity:t1') === 50 && $small->credit($c3, 10, '활동', 'activity:t2') === 0, '활동 하루 한도');
    $check($small->credit($c3, 100, '광고', 'ctxad:t1') === 100 && $small->credit($c3, 100, '광고', 'ctxad:t2') === 0, '광고는 따로 세고 따로 한도');
    // 포인트 설정
    file_put_contents($file, json_encode(['owner' => $mx($a), 'admins' => [$mx($b) => ['at' => 1]]]));
    $mall = new Mall($db, $cfg, new Stores($db, $cfg)); $mall->adminsFile = $file; $pp = new PointsPolicy($db, $cfg, $mall);
    $check($pp->get($b)['values']['daily.caps.activity'] === 50000 && ($pp->get($b)['keys']['daily.caps.activity']['step'] ?? 0) === 10000, '관리자는 볼 수 있음(1만 단위)');
    $check($code(fn () => $pp->save($b, ['values' => ['welcome.points' => 10]])) === 'NOT_ADMIN', '바꾸기는 총괄만');
    $check($code(fn () => $pp->save($a, ['values' => ['daily.caps.mini' => 1]])) === 'BAD_POLICY' && $code(fn () => $pp->save($a, ['values' => ['welcome.points' => null]])) === 'BAD_POLICY'
        && $code(fn () => $pp->save($a, ['values' => ['todayGames.min' => 50, 'todayGames.max' => 10]])) === 'BAD_POLICY', '바꿀 수 없는 값·범위 막기');
    foreach ([['daily.caps.activity', null], ['daily.caps.activity', 15000], ['daily.caps.activity', 5000], ['daily.caps.activity', 110000], ['kkbcoupon.dayPoints', 25000], ['kkbcoupon.dayPoints', 0]] as [$k, $v])
        $check($code(fn () => $pp->save($a, ['values' => [$k => $v]])) === 'BAD_POLICY', "하루 한도는 1만~10만, 1만 단위만: $k=" . json_encode($v));
    $pp->save($a, ['values' => ['daily.caps.activity' => 100000, 'daily.total' => null, 'welcome.points' => 2000, 'kkbcoupon.dayPoints' => 30000]]);
    $p = json_decode($db->one("SELECT config_value FROM kg_app_config WHERE config_key = 'policy'")['config_value'], true);
    $check($p['daily']['caps']['activity'] === 100000 && $p['daily']['total'] === PointsPolicy::NONE_TOTAL && $p['welcome']['points'] === 2000 && $p['kkbcoupon']['dayPoints'] === 30000, '전체 한도 없음은 따로 저장, 1만 단위 저장');
    $pp->save($a, ['values' => ['daily.total' => 60000]]);
    $cfg2 = Kkb\Config::load($db); (new PointsPolicy($db, $cfg2, $mall))->save($a, ['values' => ['daily.caps.activity' => 80000]]);
    $p = json_decode($db->one("SELECT config_value FROM kg_app_config WHERE config_key = 'policy'")['config_value'], true);
    $check($p['daily']['total'] === 80000, '활동 한도를 전체 한도보다 올리면 전체 한도도 함께 오름');
    $check((bool) $db->one("SELECT 1 FROM kg_admin_audit WHERE ip_hash = 'points' AND action = 'points.policy'"), '바꾼 기록');
} finally {
    @unlink($file);
    if ($saved) $db->run("REPLACE INTO kg_app_config (config_key, config_value, policy_version) VALUES ('policy', ?, ?)", [$saved['config_value'], $saved['policy_version']]); else $db->run("DELETE FROM kg_app_config WHERE config_key = 'policy'");
    $db->run("DELETE FROM kg_admin_audit WHERE ip_hash = 'points'");
    foreach ($users as $uid) { $db->run('DELETE FROM kg_invites WHERE invitee_id = ? OR inviter_id = ?', [$uid, $uid]); $db->run('DELETE FROM kg_invite_codes WHERE user_id = ?', [$uid]);
        foreach (['kg_idempotency', 'kg_daily_reward_counters', 'kg_reward_ledger', 'kg_reward_wallets', 'kg_matrix_accounts', 'kg_accounts'] as $t) $db->run("DELETE FROM $t WHERE user_id = ?", [$uid]); }
}
echo "points-rules: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
