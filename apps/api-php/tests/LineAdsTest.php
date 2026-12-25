<?php
declare(strict_types=1);
// 메시지 아래 광고줄: 꺼지면 빈 목록, 관리자 저장 검사, 10초 확인, 하루 한 번, 오늘 받은 것 알려 주기
require __DIR__ . '/../src/autoload.php';
use Kkb\{App, Config, Db};
use Kkb\Http\{ApiError, Request};
use Kkb\Auth\DevHeaderAuth as Auth;
use Kkb\Services\{LineAds, Mall, Stores};

if (!str_contains((string) getenv('KG_DB_DSN'), 'dbname=kg_test')) throw new Exception('시험 DB 필요');
$db = new Db(getenv('KG_DB_DSN'), getenv('KG_DB_USER'), getenv('KG_DB_PASS'));
$mk = function (int $on) { $c = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
    (new ReflectionProperty(Config::class, 'values'))->setValue($c, array_replace_recursive(Config::DEFAULTS, ['features' => ['lineads' => $on, 'designadmin' => 0]])); return $c; };
$pass = 0; $fail = 0; $check = function (bool $ok, string $what) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $what\n"; } };
$code = function (callable $f) { try { $f(); return 'OK'; } catch (ApiError $e) { return $e->codeName; } };
$cfg = $mk(1); $off = $mk(0);
$mall = new Mall($db, $cfg, new Stores($db, $cfg)); $boss = 'eeeeeeee-0000-4000-8000-0000000001a0'; $bossMx = '@lineboss:test.invalid';
$admins = sys_get_temp_dir() . '/kg-lineads-' . getmypid() . '.json'; file_put_contents($admins, json_encode(['owner' => $bossMx, 'admins' => (object) []])); $mall->adminsFile = $admins;
$devN = 771001; $user = Auth::uuidFor($devN);
Kkb\Services\ShopDocs::$ticketSecret = str_repeat('s', 40);
$tk = function (string $w = 'save', string $d = 'lineads') use ($bossMx) { $p = rtrim(strtr(base64_encode(json_encode(['a' => $bossMx, 'd' => $d, 'w' => $w, 'e' => time() + 60, 'n' => bin2hex(random_bytes(16))])), '+/', '-_'), '='); return $p . '.' . hash_hmac('sha256', "shopdoc-ticket\n" . $p, Kkb\Services\ShopDocs::$ticketSecret); };
$app = new App($db, new Auth(), new Kkb\Coupons\KgCouponClient($db, 3), false, $cfg);
$post = fn (string $path, array $b) => $app->handle(new Request('POST', $path, ['authorization' => "Bearer dev-$devN", 'idempotency-key' => bin2hex(random_bytes(12))], json_encode($b)));
try {
    $db->run('INSERT IGNORE INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', [$bossMx, $boss]);
    $l = new LineAds($db, $cfg);
    $check((new LineAds($db, $off))->live($user) === ['ads' => []], '꺼지면 빈 목록');
    $check(array_column($l->live()['ads'], 'id') === ['line-talk', 'line-app'] && $l->live()['waitMs'] === 10_000 && !isset($l->live()['ads'][0]['on']), '기본 광고 둘, 10초');
    $check($code(fn () => $l->adminSave($user, $mall, ['ads' => []])) !== 'OK', '관리자가 아니면 못 바꿈');
    $check($code(fn () => $l->adminSave($boss, $mall, ['ads' => [['id' => 'line-app', 'title' => '앱', 'on' => true]]])) === 'TICKET_REQUIRED' && $code(fn () => $l->adminSave($boss, $mall, ['ticket' => $tk('view'), 'ads' => []])) === 'TICKET_REQUIRED', '저장은 저장 서명표가 있어야 함');
    foreach ([['href' => 'javascript:alert(1)'], ['href' => 'http://a.test'], ['img' => 'https://x.test/a.png'], ['img' => '//evil.test/x.png'], ['img' => '/a/../../x.png'], ['on' => 'false'], ['title' => ''], ['title' => str_repeat('가', 21)], ['id' => 'line-x']] as $bad)
        $check($code(fn () => $l->adminSave($boss, $mall, ['ticket' => $tk(), 'ads' => [$bad + ['id' => 'line-app', 'title' => '앱', 'on' => true]]])) === 'BAD_ADS', '나쁜 값 거절 ' . json_encode($bad));
    $saved = $l->adminSave($boss, $mall, ['ticket' => $tk(), 'ads' => [['id' => 'line-app', 'on' => false, 'title' => '까까바 앱', 'body' => '할인', 'img' => '/brand/app.webp', 'href' => 'https://kkakkaba.test/app']]]);
    $check($saved['ads'][1]['href'] === 'https://kkakkaba.test/app' && array_column($l->live()['ads'], 'id') === ['line-talk'], '저장하면 끈 광고는 회원에게 안 보임');
    $l->adminSave($boss, $mall, ['ticket' => $tk(), 'ads' => [['id' => 'line-talk', 'on' => true, 'title' => '<b>까까바톡</b>', 'body' => '']]]);
    $check($l->all()[1]['on'] === false && $l->all()[1]['href'] === 'https://kkakkaba.test/app' && $l->all()[0]['title'] === '<b>까까바톡</b>', '빠진 광고는 그대로, 글자는 그대로 저장(앱이 글자로 그림)');
    $check($db->one("SELECT 1 FROM kg_admin_audit WHERE action = 'lineads.save' AND detail LIKE '%lineboss%'") !== null, '저장 기록');
    // 포인트: 보기 시작 → 10초 전 확인은 거절 → 10초 뒤 한 번만
    [$s, $r0] = $post("/v1/ads/view", ["id" => "line-talk"]); $check($s === 200, "보기 시작 " . json_encode($r0, JSON_UNESCAPED_UNICODE));
    [$s, $r] = $post('/v1/ads/confirm', ['id' => 'line-talk']); $check($s === 429, '10초 전에는 거절');
    [$s] = $post('/v1/ads/view', ['id' => 'line-app']); $check($s === 404, '끈 광고는 못 봄');
    $db->run('UPDATE kg_ad_views SET started = started - 6000 WHERE uid = ?', [$user]);
    [$s] = $post('/v1/ads/confirm', ['id' => 'line-talk']); $check($s === 429, '6초도 아직 거절(광고줄은 10초)');
    $db->run('UPDATE kg_ad_views SET started = started - 5000 WHERE uid = ?', [$user]);
    [$s, $r] = $post('/v1/ads/confirm', ['id' => 'line-talk']); $check($s === 200 && $r['awarded'] > 0, '10초 뒤 적립');
    [$s, $r] = $post('/v1/ads/confirm', ['id' => 'line-talk']); $check($s === 200 && $r['awarded'] === 0, '같은 광고는 하루 한 번');
    $g = array_column($l->adminGet($boss, $mall)['ads'], 'done', 'id'); $check($g['line-talk']['today'] >= 1 && $g['line-talk']['week'] >= $g['line-talk']['today'] && isset($g['line-app']), '관리자: 오늘 끝까지 본 사람과 7일 합계');
    $live = $l->live($user); $check($live['got'] === ['line-talk'] && $live['left'] === 9 && $live['points'] > 0, '오늘 받은 것과 남은 횟수');
} finally {
    $db->run('DELETE FROM kg_ad_views WHERE uid = ?', [$user]);
    $db->run("DELETE FROM kg_app_config WHERE config_key = 'lineads'");
    $db->run('DELETE FROM kg_matrix_accounts WHERE user_id = ?', [$boss]); $db->run("DELETE FROM kg_admin_audit WHERE detail LIKE '%lineboss%'"); @unlink($admins);
}
echo "lineads: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
