<?php
declare(strict_types=1);
// 모든 설정: 처음 값이 하나도 빠지지 않는지, 권한·서명표·범위·서로 맞는 값, 저장한 값이 실제로 쓰이는지
require __DIR__ . '/../src/autoload.php';
use Kkb\{App, Config, Db};
use Kkb\Http\{ApiError, Request};
use Kkb\Auth\DevHeaderAuth as Auth;
use Kkb\Services\{Envelopes, Mall, PointsPolicy, Settings, ShopDocs, Stores};

$pass = 0; $fail = 0; $check = function (bool $ok, string $what) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $what\n"; } };
$leaf = function (array $a, string $p = '') use (&$leaf): array { $o = []; foreach ($a as $k => $v) $o += is_array($v) ? $leaf($v, "$p$k.") : ["$p$k" => $v]; return $o; };
$all = $leaf(Config::DEFAULTS); $keys = Settings::keys(); $def = Config::defaults();
$locked = fn (string $k) => array_filter(array_keys(Settings::LOCKED), fn ($l) => $l === $k || str_ends_with($l, '*') && str_starts_with($k, substr($l, 0, -1))) !== [];
foreach ($all as $k => $v) $check((isset($keys[$k]) ? 1 : 0) + (isset(PointsPolicy::KEYS[$k]) ? 1 : 0) + ($locked($k) ? 1 : 0) === 1, "설정 화면, 포인트 설정, 잠근 값 가운데 꼭 한 곳에만: $k");
$check(count($keys) === array_sum(array_map('count', Settings::GROUPS)), '같은 값을 두 묶음에 적지 않음');
foreach ($keys as $k => [$name, $min, $max]) $check(array_key_exists($k, $all) && $all[$k] >= $min && $all[$k] <= $max && $name !== '', "처음 값이 범위 안: $k");
Settings::together(fn (string $k): int => (int) $def->get($k)); $check(true, '처음 값끼리 맞음');

if (!str_contains((string) getenv('KG_DB_DSN'), 'dbname=kg_test')) throw new Exception('시험 DB 필요');
$db = new Db(getenv('KG_DB_DSN'), getenv('KG_DB_USER'), getenv('KG_DB_PASS'));
$code = function (callable $f) { try { $f(); return 'OK'; } catch (ApiError $e) { return $e->codeName; } };
$was = $db->one("SELECT config_value, policy_version FROM kg_app_config WHERE config_key = 'policy'"); $db->run("DELETE FROM kg_app_config WHERE config_key = 'policy'");
$boss = 'eeeeeeee-0000-4000-8000-0000000002a0'; $sub = 'eeeeeeee-0000-4000-8000-0000000002a1'; $mx = ['@setboss:test.invalid' => $boss, '@setsub:test.invalid' => $sub];
$admins = sys_get_temp_dir() . '/kg-settings-' . getmypid() . '.json'; file_put_contents($admins, json_encode(['owner' => '@setboss:test.invalid', 'admins' => ['@setsub:test.invalid' => 1]]));
$svc = function () use ($db, $admins) { $cfg = Config::load($db); $m = new Mall($db, $cfg, new Stores($db, $cfg)); $m->adminsFile = $admins; return new Settings($db, $cfg, $m); };
ShopDocs::$ticketSecret = str_repeat('s', 40);
$tk = function (string $d = 'settings', string $w = 'save', string $a = '@setboss:test.invalid') { $p = rtrim(strtr(base64_encode(json_encode(['a' => $a, 'd' => $d, 'w' => $w, 'e' => time() + 60, 'n' => bin2hex(random_bytes(16))])), '+/', '-_'), '='); return $p . '.' . hash_hmac('sha256', "shopdoc-ticket\n" . $p, ShopDocs::$ticketSecret); };
$save = fn (array $v, ?string $t = null, ?string $u = null) => $svc()->save($u ?? $boss, ['values' => $v, 'ticket' => $t ?? $tk()]);
try {
    foreach ($mx as $m => $u) $db->run('INSERT IGNORE INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', [$m, $u]);
    $check($code(fn () => $svc()->get(Auth::uuidFor(771002))) !== 'OK' && $code(fn () => $save(['rules.pollPoints' => 5], null, Auth::uuidFor(771002))) !== 'OK', '회원은 보지도 바꾸지도 못함');
    $check($code(fn () => $svc()->get($sub)) === 'OK' && $code(fn () => $save(['rules.pollPoints' => 5], $tk('settings', 'save', '@setsub:test.invalid'), $sub)) !== 'OK', '관리자는 보기만, 바꾸기는 총관리자만');
    foreach ([null, 'x', $tk('lineads'), $tk('settings', 'view'), $tk('settings', 'save', '@setsub:test.invalid')] as $t) $check($code(fn () => $svc()->save($boss, ['values' => ['rules.pollPoints' => 5], 'ticket' => $t])) === 'TICKET_REQUIRED', '2단계 인증 서명표가 있어야 바꿈');
    foreach ([['rules.pollPoints' => -1], ['rules.pollPoints' => 1001], ['rules.pollPoints' => '5'], ['rules.pollPoints' => 5.5], ['rules.pollPoints' => null], ['payoutEnabled' => 1], ['talk.returnUrl' => 1], ['welcome.points' => 5], ['x' => 1], [], [5]] as $v) $check($code(fn () => $save($v)) === 'BAD_POLICY', '틀린 값 거절 ' . json_encode($v));
    foreach ([['live.aiMin' => 2000], ['live.preMin' => 6], ['live.durationSec' => 599], ['live.aiWinFromPermille' => 950], ['mini.quiz.passScore' => 6], ['mini.shoot.tiers.1.0' => 30], ['adPoints.minOrder' => 6000000], ['grade.1' => 20000], ['rules.giftMin' => 2000], ['rules.giftDay' => 20000]] as $v) $check($code(fn () => $save($v)) === 'BAD_POLICY', '서로 안 맞는 값 거절 ' . json_encode($v));
    $check(Config::load($db)->values === $def->values, '거절한 뒤에는 아무것도 바뀌지 않음');
    foreach ([['rules.healthMin' => 6], ['mini.shoot.lifeMs' => 1999]] as $v) { try { $save($v); $bad = false; } catch (ApiError) { $bad = true; } $check($bad, '아무도 깰 수 없게 되는 값 거절 ' . json_encode($v)); }
    $t = $tk(); $save(['rules.pollPoints' => 7, 'attendanceRewards.1' => 123, 'mini.shoot.tiers.0.1' => 450, 'mini.memory.pairs.8' => 310, 'rules.giftMax' => 2000, 'member.price' => 5000], $t);
    $c = Config::load($db); $want = $def->values; $want['rules']['pollPoints'] = 7; $want['attendanceRewards'][1] = 123; $want['mini']['shoot']['tiers'][0][1] = 450; $want['mini']['memory']['pairs'][8] = 310; $want['rules']['giftMax'] = 2000; $want['member']['price'] = 5000;
    $check($c->values === $want, '보낸 값만 바뀌고 나머지는 그대로');
    $check($code(fn () => $svc()->save($boss, ['values' => ['rules.pollPoints' => 8], 'ticket' => $t])) === 'TICKET_REQUIRED', '같은 서명표는 한 번만');
    $save(['rules.pollPoints' => 9]); $check(Config::load($db)->get('attendanceRewards.1') === 123, '다시 저장해도 전에 바꾼 값은 남음');
    $check($code(fn () => Envelopes::split(['total' => 2000, 'count' => 2])) === 'BAD_AMOUNT' && Envelopes::split(['total' => 2000, 'count' => 2], $c)['each'] === 1000, '바꾼 한도가 봉투에 쓰임');
    $save(['features.welcome' => 1]); $since = Config::load($db)->get('welcome.since'); $save(['features.welcome' => 1, 'rules.pollPoints' => 6]);
    $check($since !== '' && Config::load($db)->get('welcome.since') === $since, '환영 포인트를 켠 시각은 켤 때 한 번만 적음'); $save(['features.welcome' => 0]); $check(Config::load($db)->get('welcome.since') === '', '끄면 지움');
    $v = $svc()->get($boss); $one = null; foreach ($v['groups'] as $g) foreach ($g['items'] as $i) if ($i['key'] === 'rules.pollPoints') $one = $i;
    $check($one['value'] === 6 && $one['first'] === 10 && $v['log'][0]['by'] === '@setboss:test.invalid' && $v['log'][0]['diff'][0] === ['name' => '가입 환영 포인트', 'from' => 1, 'to' => 0], '지금 값과 처음 값, 바꾼 기록');
    $check(!str_contains(json_encode($v), 'returning.php'), '잠근 값은 이름과 까닭만 보임');
    // 앱 글에 적히는 값은 공개 기능 목록에 함께 나가고, 바꾼 값을 따른다
    $save(['rules.stampGoal' => 12, 'decor.crown' => 1500, 'grade.1' => 4000]); $c = Config::load($db);
    $check($c->shown()['rules.stampGoal'] === 12 && $c->shown()['daily.total'] === (int) $c->get('daily.total') && Kkb\Services\Social::grade(3500, $c)['name'] === '새싹' && Kkb\Services\Social::grade(4000, $c)['name'] === '떡잎', '바꾼 값이 공개 목록과 등급에 쓰임');
    // 주소까지: 쇼핑몰 스위치가 꺼져 있어도 열리고, 관리자가 아니면 막힘
    $app = new App($db, new Auth(), new Kkb\Coupons\KgCouponClient($db, 3), false, Config::load($db));
    foreach (['GET', 'POST'] as $m) { [$s, $r] = $app->handle(new Request($m, '/v1/mall/review/settings', ['authorization' => 'Bearer dev-771002', 'idempotency-key' => bin2hex(random_bytes(12))], $m === 'POST' ? '{"values":{"rules.pollPoints":1}}' : '')); $check(($r['code'] ?? '') === 'MATRIX_LINK_REQUIRED', "$m 주소는 있고 회원은 막힘 " . json_encode($r)); }
} finally {
    $db->run("DELETE FROM kg_app_config WHERE config_key = 'policy'");
    if ($was) $db->run("INSERT INTO kg_app_config (config_key, config_value, policy_version) VALUES ('policy', ?, ?)", [$was['config_value'], $was['policy_version']]);
    $db->run("DELETE FROM kg_matrix_accounts WHERE matrix_user_id LIKE '@set%:test.invalid'"); $db->run("DELETE FROM kg_admin_audit WHERE ip_hash = 'settings'"); @unlink($admins);
}
echo "settings: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
