<?php
declare(strict_types=1);
// 가게 도장: 끝난 주문만 하루 1개, 10개마다 한 번만 지급, 내 가게·직원·선물·반품 제외, 쇼핑 배지와 랭킹 계산
require __DIR__ . '/../src/autoload.php';
use Kkb\{App, Config, Db, Ledger};
use Kkb\Auth\GuestCookieAuth;
use Kkb\Coupons\KgCouponClient;
use Kkb\Http\Request;

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
if (!preg_match('/^kg_test_[a-z0-9_]+$/D', (string) $db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('test DB only');
$pass = 0; $fail = 0; $n = 0; $check = function (bool $ok, string $what) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $what\n"; } };
$origin = 'https://kkakkabatalk.com'; $auth = new GuestCookieAuth($db, str_repeat('s', 40), $origin, '/api', true);
$conf = function (array $v) { $c = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
    (new ReflectionProperty(Config::class, 'values'))->setValue($c, array_replace_recursive(Config::DEFAULTS, ['rateLimitPerMinute' => 10000], $v)); return $c; };
$app = fn (array $v) => new App($db, $auth, new KgCouponClient($db, 3), false, $conf($v));
$on = $app(['features' => ['shopstamps' => 1]]); $off = $app([]);
$r = function (App $a, string $who, string $m, string $p, ?string $key = null) use ($origin, &$n) {
    return $a->handle(new Request($m, $p, ['origin' => $origin, 'idempotency-key' => $key ?? 'sst-' . getmypid() . '-' . (++$n), 'cookie' => $who], ''));
};
$user = function () use ($db, $auth, $origin): array {
    [$id, $c] = $auth->issue(new Request('POST', '/v1/auth/guest', ['origin' => $origin], '')); preg_match('/kg_sid=[^;]+/', $c, $m); $mx = '@s' . bin2hex(random_bytes(4)) . ':talk.test';
    $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', [$mx, $id]); return [$id, $m[0], $mx];
};
[$ownerId, $owner] = $user(); [$aId, $a] = $user(); [$bId, $b] = $user(); [$wId, $w, $wMx] = $user();
$sid = 's' . substr(bin2hex(random_bytes(10)), 0, 15);
$db->run("INSERT INTO kg_mall_shops (id, owner_id, status, data) VALUES (?, ?, 'APPROVED', ?)", [$sid, $ownerId, json_encode(['name' => '도장 가게', 'staff' => [$wMx]], JSON_UNESCAPED_UNICODE)]);
$order = function (string $uid, string $kst, string $status = 'picked', int $total = 5000, ?string $gift = null) use ($db, $sid): string {
    $id = bin2hex(random_bytes(16)); $at = Db::msToDt((int) Db::dtToMs("$kst:00") - 9 * 3_600_000);
    $db->run("INSERT INTO kg_mall_orders (id, user_id, shop_id, shop_name, lines_json, total, status, log_json, created_at, gift_id) VALUES (?, ?, ?, '도장 가게', '[]', ?, ?, '[]', ?, ?)", [$id, $uid, $sid, $total, $status, $at, $gift]); return $id;
};
$card = fn (string $who) => $r($on, $who, 'GET', '/v1/stamps')[1]['shops'][0] ?? null;
$claim = fn (string $who, ?string $key = null) => $r($on, $who, 'POST', "/v1/stamps/shop/$sid", $key);
$bal = fn (string $id) => (int) ($db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$id])['balance'] ?? 0);

$check(!isset($r($off, $a, 'GET', '/v1/stamps')[1]['shops']) && $r($off, $a, 'POST', "/v1/stamps/shop/$sid")[1]['code'] === 'FEATURE_OFF', '꺼져 있으면 예전 응답 그대로, 받기는 막음');
$check($claim($a)[0] === 404, '주문이 없으면 404');
$last = '';
for ($d = 1; $d <= 9; $d++) $last = $order($aId, sprintf('2026-11-%02d 10:00', $d), $d % 2 ? 'picked' : 'delivered');
$order($aId, '2026-11-09 23:59'); // 같은 한국 날짜
foreach (['placed', 'ready', 'canceled', 'returned', 'noshow', 'returning'] as $i => $s) $order($aId, '2026-11-2' . $i . ' 10:00', $s);
$order($aId, '2026-11-27 10:00', 'picked', 999); $order($aId, '2026-11-28 10:00', 'delivered', 5000, bin2hex(random_bytes(16)));
$check($card($a) === ['shopId' => $sid, 'name' => '도장 가게', 'stamps' => 9, 'rewards' => 0, 'ready' => 0], '하루 1개, 끝난 주문만, 소액·선물 제외');
$check($claim($a)[1]['code'] === 'NOT_DONE' && $bal($aId) === 0, '9개로는 받을 수 없음');
$order($aId, '2026-11-10 00:01'); // 한국 시각 자정이 지나면 새 도장 (UTC로는 앞날)
$check($card($a)['stamps'] === 0 && $card($a)['ready'] === 1, '10개면 받을 수 있는 판 1개');
$small = $app(['features' => ['shopstamps' => 1], 'daily' => ['caps' => ['stamp' => 500]]]);
$check(($r($small, $a, 'POST', "/v1/stamps/shop/$sid")[1]['code'] ?? '') === 'DAY_LIMIT' && $bal($aId) === 0 && $card($a)['ready'] === 1, '하루 한도에 걸리면 일부만 주지 않고 그대로 둠');
$k = 'sst-same-key-' . getmypid(); $x = $claim($a, $k); $y = $claim($a, $k);
$check($x[0] === 200 && $x[1] === ['credited' => 1000, 'balance' => 1000] && $y[1] === $x[1] && $bal($aId) === 1000, '1,000P, 같은 요청은 한 번만');
$check($claim($a)[1]['code'] === 'NOT_DONE' && $card($a) === ['shopId' => $sid, 'name' => '도장 가게', 'stamps' => 0, 'rewards' => 1, 'ready' => 0], '한 판은 한 번만');
$db->run("UPDATE kg_mall_orders SET status = 'returned' WHERE id = ?", [$last]); $db->run("UPDATE kg_mall_orders SET status = 'returned' WHERE user_id = ? AND created_at >= '2026-11-09 00:00:00' AND created_at < '2026-11-09 15:00:00'", [$aId]);
$order($aId, '2026-12-01 10:00');
$check($card($a)['stamps'] === 0 && $card($a)['ready'] === 0, '받은 뒤 반품하면 다음 판이 그만큼 늦음');
for ($d = 1; $d <= 10; $d++) { $order($ownerId, sprintf('2026-11-%02d 10:00', $d)); $order($wId, sprintf('2026-11-%02d 10:00', $d)); }
$check($card($owner) === null && $claim($owner)[0] === 404 && $card($w) === null && $claim($w)[0] === 404, '사장님과 직원은 내 가게 도장을 못 모음');
$check($r($on, $b, 'POST', "/v1/stamps/shop/$sid")[0] === 404 && $r($on, $a, 'POST', '/v1/stamps/shop/s%27%20OR%201')[0] === 404, '남의 주문·이상한 번호는 404');
$src = (string) (new ReflectionClassConstant(\Kkb\Services\AppSend::class, 'EARNED'))->getValue()[0];
$check(!in_array('shopstamp', (new ReflectionClassConstant(\Kkb\Services\AppSend::class, 'EARNED'))->getValue(), true) && $src !== '', '까까바 할인권으로 바꿀 수 있는 출처가 아님');

// 관리자가 도장 수를 바꿈: 이미 쓴 도장은 받을 때 개수로 센다
[$cId, $cc] = $user(); for ($d = 1; $d <= 10; $d++) $order($cId, sprintf('2026-11-%02d 10:00', $d));
$five = $app(['features' => ['shopstamps' => 1], 'rules' => ['stampGoal' => 5], 'daily' => ['total' => 9000, 'caps' => ['stamp' => 9000]]]); $see = fn (App $x) => array_slice($r($x, $cc, 'GET', '/v1/stamps')[1]['shops'][0], 2);
$check($claim($cc)[0] === 200 && $see($five) === ['stamps' => 0, 'rewards' => 1, 'ready' => 0] && $r($five, $cc, 'POST', "/v1/stamps/shop/$sid")[1]['code'] === 'NOT_DONE', '10개로 받은 뒤 5개로 줄여도 지난 도장으로 또 받지 못함');
for ($d = 11; $d <= 17; $d++) $order($cId, sprintf('2026-11-%02d 10:00', $d));
$check($r($five, $cc, 'POST', "/v1/stamps/shop/$sid")[0] === 200 && $see($five) === ['stamps' => 2, 'rewards' => 2, 'ready' => 0] && $see($on) === ['stamps' => 2, 'rewards' => 2, 'ready' => 0], '5개로 받은 뒤 10개로 늘려도 남은 도장 2개는 그대로');
$db->run("UPDATE kg_reward_ledger SET source_key = ? WHERE user_id = ? AND source_key LIKE 'shopstamp:%:1:10'", ["shopstamp:$sid:1", $cId]); $check($see($five) === ['stamps' => 2, 'rewards' => 2, 'ready' => 0], '개수가 없는 옛 기록은 10개로 셈');

// 배지 숫자
foreach (['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-05', '2026-11-06'] as $d) $db->run("INSERT INTO kg_mission_claims (user_id, mission_id, period_key) VALUES (?, 'attendance', ?)", [$aId, $d]);
$st = $r($off, $a, 'GET', '/v1/badges')[1]['stats'];
$check($st['streak'] === 3 && $st['shops'] === 1 && $st['stampCards'] === 1 && $st['attendance'] === 5, '연속 출석은 가장 길게 이어진 날(달이 바뀌어도), 가게 수, 도장판 수');
$check($st['orders'] === (int) $db->one("SELECT COUNT(*) n FROM kg_mall_orders WHERE user_id = ? AND gift_id IS NULL AND status IN ('picked','delivered')", [$aId])['n'] && $r($off, $owner, 'GET', '/v1/badges')[1]['stats']['orders'] === 0 && $r($off, $b, 'GET', '/v1/badges')[1]['stats']['streak'] === 0, '주문 수, 내 가게 주문은 0, 기록이 없으면 0');

// 랭킹: 선물·봉투·진급 축하는 순위에 넣지 않음
$l = new Ledger($db, $conf([])); $t = bin2hex(random_bytes(4));
$db->tx(fn () => $l->credit($bId, 40000, '선물', "pgift:in:$t")); $db->tx(fn () => $l->credit($bId, 70, '진급', 'promo:1')); $db->tx(fn () => $l->credit($bId, 100, '운세', "fortune:$t"));
foreach (['day', 'week', 'month'] as $p) { $q = $on->extras->ranking($bId, $p); $check($q['me']['points'] === 100, "랭킹 $p 는 활동으로 모은 100P만"); }

echo "ShopStampsTest: $pass passed, $fail failed\n"; exit($fail ? 1 : 0);
