<?php
declare(strict_types=1);
// 기프트 샵: 재고가 정확히 한 번 돌아오는지, 보낸 사람·받는 사람·가게가 볼 수 없는 것, 하루 한도, 탈퇴
require __DIR__ . '/../src/autoload.php';
use Kkb\{App, Config, Db};
use Kkb\Auth\GuestCookieAuth;
use Kkb\Coupons\KgCouponClient;
use Kkb\Http\Request;
use Kkb\Services\MallGifts;

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
if (!preg_match('/^kg_test_[a-z0-9_]+$/D', (string) $db->one('SELECT DATABASE() db')['db'])) throw new RuntimeException('test DB only');
$pass = 0; $fail = 0; $n = 0; $check = function (bool $ok, string $what) use (&$pass, &$fail) { if ($ok) $pass++; else { $fail++; echo "FAIL: $what\n"; } };
$origin = 'https://kkakkabatalk.com'; $auth = new GuestCookieAuth($db, str_repeat('g', 40), $origin, '/api', true);
$mk = function (array $f) use ($db, $auth) { $c = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
    (new ReflectionProperty(Config::class, 'values'))->setValue($c, array_replace_recursive(Config::DEFAULTS, ['features' => $f, 'rateLimitPerMinute' => 10000])); return new App($db, $auth, new KgCouponClient($db, 3), false, $c); };
$app = $mk(['shopmall' => 1, 'giftshop' => 1]);
$call = function (App $app, string $who, string $m, string $p, ?array $b = null, ?string $key = null) use ($origin, &$n) {
    return $app->handle(new Request($m, $p, ['origin' => $origin, 'idempotency-key' => $key ?? 'gift-' . getmypid() . '-' . (++$n), 'cookie' => $who], $b === null ? '' : json_encode($b)));
};
$r = fn (string $who, string $m, string $p, ?array $b = null, ?string $key = null) => $call($app, $who, $m, $p, $b, $key);
$user = function (string $name) use ($db, $auth, $origin): array {
    [$id, $c] = $auth->issue(new Request('POST', '/v1/auth/guest', ['origin' => $origin], '')); preg_match('/kg_sid=[^;]+/', $c, $m); $mx = "@$name" . bin2hex(random_bytes(3)) . ':talk.test';
    $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', [$mx, $id]); return [$id, $m[0], $mx];
};
[$ownerId, $owner, $ownerMx] = $user('gshop'); [$aId, $a, $aMx] = $user('giver'); [$bId, $b, $bMx] = $user('taker'); [$cId, $c, $cMx] = $user('third');
$sid = 's' . bin2hex(random_bytes(7)) . 'a'; $item = 'i' . bin2hex(random_bytes(9)) . 'a';
$shopData = ['name' => '선물 가게', 'intro' => '', 'logo' => '', 'cover' => '', 'address' => '', 'phone' => '', 'owner' => '', 'bizNo' => '', 'mailOrderNo' => '', 'open' => 0, 'close' => 1440, 'offDays' => [], 'notice' => '', 'coupons' => [],
    'shipping' => ['base' => 3000, 'freeFrom' => 50000, 'jeju' => 4000, 'island' => 5000, 'islandZips' => ['40200']]];
$db->run("INSERT INTO kg_mall_shops (id, owner_id, status, data) VALUES (?, ?, 'APPROVED', ?)", [$sid, $ownerId, json_encode($shopData, JSON_UNESCAPED_UNICODE)]);
$p = ['name' => '시험 머그컵', 'category' => '주방', 'categoryPath' => ['주방'], 'price' => 12000, 'sale' => 10000, 'photos' => ['uploads/m' . str_repeat('a', 24) . '.webp'], 'options' => [], 'variants' => [], 'stock' => 10, 'places' => [], 'hold' => 0, 'keywords' => [], 'unit' => null, 'facts' => [], 'prep' => 60, 'deal' => null, 'bulk' => [], 'gift' => true];
$db->run("INSERT INTO kg_mall_items (id, shop_id, status, data, page) VALUES (?, ?, 'open', ?, '[]')", [$item, $sid, json_encode($p, JSON_UNESCAPED_UNICODE)]);
$stock = function () use ($db, $item) { $x = $db->one('SELECT data, sold FROM kg_mall_items WHERE id = ?', [$item]); return [json_decode($x['data'], true)['stock'], (int) $x['sold']]; };
$gift = ['to' => $bMx, 'itemId' => $item, 'key' => '', 'qty' => 2, 'card' => '생일 축하해요', 'expectTotal' => 23000];
$send = fn (array $more = [], ?string $key = null) => $r($a, 'POST', '/v1/mall/gifts', $more + $gift, $key);

$check($call($mk(['shopmall' => 1]), $a, 'POST', '/v1/mall/gifts', $gift)[1]['code'] === 'FEATURE_OFF', '꺼져 있으면 403');
$check($call($mk(['shopmall' => 1, 'giftshop' => 1, 'pay' => 1]), $a, 'POST', '/v1/mall/gifts', $gift)[1]['code'] === 'GIFT_PAY', '결제가 켜진 동안은 막음');
foreach (['GIFT_SELF' => ['to' => $aMx], 'GIFT_CLOSED' => ['to' => '@nobody:talk.test'], 'GIFT_OWNER' => ['to' => $ownerMx], 'CARD_CONTACT' => ['card' => '전화 010-1234-5678'], 'CARD_LONG' => ['card' => str_repeat('가', 81)], 'PRICE_CHANGED' => ['expectTotal' => 20000], 'SOLD_OUT' => ['key' => '없는 옵션'], 'BAD_GIFT' => ['qty' => 11]] as $code => $bad)
    $check(($send($bad)[1]['code'] ?? '') === $code, "거절 $code");
$check($send(['card' => 'www.example.com'])[1]['code'] === 'CARD_CONTACT' && $stock() === [10, 0], '거절하면 재고는 그대로');

// 보내기와 서로 보이는 것
[$s1, $g1] = $send([], 'gift-same-key-' . getmypid()); $again = $send([], 'gift-same-key-' . getmypid());
$check($s1 === 200 && $again[1]['id'] === $g1['id'] && $stock() === [8, 2], '보낼 때 재고를 빼고, 같은 요청은 한 번만');
$check($g1['total'] === 23000 && $g1['state'] === 'waiting' && $g1['to'] === $bMx && !isset($g1['shopTalk']), '보낸 사람은 값을 봄');
$got = $r($b, 'GET', '/v1/mall/gifts')[1]['got'][0];
$check($got['from'] === $aMx && $got['card'] === '생일 축하해요' && !isset($got['total'], $got['ship']) && !str_contains(json_encode($got), '23000') && !str_contains(json_encode($got), '10000'), '받는 사람은 값을 못 봄');
$check($r($owner, 'GET', '/v1/mall/mine')[1]['orders'] === [], '받기 전에는 가게에 안 보임');
$path = "/v1/mall/gifts/{$g1['id']}";
$check($r($c, 'POST', "$path/accept", ['zip' => '06236'])[0] === 404 && $r($a, 'POST', "$path/accept", ['zip' => '06236'])[0] === 404 && $r($a, 'POST', "$path/decline")[0] === 404 && $r($b, 'POST', "$path/cancel")[0] === 404, '남이 대신 받거나 끝낼 수 없음');
$check($r($b, 'POST', "$path/accept", ['zip' => '1'])[0] === 422 && $stock() === [8, 2], '우편번호가 틀리면 그대로 기다림');
[$ac, $ag] = $r($b, 'POST', "$path/accept", ['zip' => '63000']);
$check($ac === 200 && $ag['state'] === 'accepted' && preg_match('/^[a-f0-9]{32}$/D', $ag['orderId']) === 1 && $stock() === [8, 2], '받으면 주문이 생기고 재고는 다시 빼지 않음');
$check($r($b, 'POST', "$path/accept", ['zip' => '63000'])[1]['code'] === 'GIFT_DONE' && $r($a, 'POST', "$path/cancel")[1]['code'] === 'GIFT_DONE' && $r($b, 'POST', "$path/decline")[1]['code'] === 'GIFT_DONE', '받은 뒤에는 다시 받거나 취소·거절할 수 없음');
$shopSees = $r($owner, 'GET', '/v1/mall/mine')[1]['orders'][0];
$check($shopSees['total'] === 23000 && $shopSees['gift'] === true && $shopSees['payer'] === $aMx && $shopSees['talk'] === $bMx && $shopSees['shipping']['zip'] === '63000' && $shopSees['shipping']['surcharge'] === 0, '가게는 값, 셈할 사람, 보낼 곳을 봄. 제주 추가 배송비 없음');
$oid = $ag['orderId'];
$orderOf = fn () => array_values(array_filter($app->mall->myOrders($bId), fn ($x) => $x['id'] === $oid))[0] ?? [];
$check(($orderOf()['total'] ?? -1) === 0 && $orderOf()['lines'][0]['sum'] === 0 && $orderOf()['shipping']['total'] === 0 && !str_contains(json_encode($orderOf()), '23000'), '받는 사람의 주문 목록에도 값이 없음');
$first = $app->mall->benefits($bId, $sid);
$check($first === ['first' => true, 'spent' => 0], '선물은 받는 사람의 첫 주문과 누적 금액에 안 들어감');
$check($r($owner, 'POST', "/v1/mall/orders/$oid/accept", [])[0] === 200 && $r($owner, 'POST', "/v1/mall/orders/$oid/ship", ['carrier' => 'cj', 'no' => '123456789012'])[0] === 200, '가게가 접수하고 보냄');
$sent = $r($a, 'GET', '/v1/mall/gifts')[1]['sent'][0]; $raw = json_encode($sent);
$check($sent['state'] === 'shipped' && $sent['shopTalk'] === $ownerMx && !str_contains($raw, '63000') && !str_contains($raw, '123456789012') && !str_contains($raw, $oid), '보낸 사람은 우편번호·송장·주문 번호를 못 봄');
$rcv = $r($b, 'POST', "/v1/mall/orders/$oid/receive", []);
$check($rcv[0] === 200 && $rcv[1]['total'] === 0 && $rcv[1]['shipping']['parcel']['no'] === '123456789012', '받는 사람은 송장을 보고, 답에도 값이 없음');
$check($r($a, 'POST', "/v1/mall/orders/$oid/return", [])[0] === 404, '보낸 사람은 반품을 신청할 수 없음');
$r($b, 'POST', "/v1/mall/orders/$oid/return", ['reason' => '파손']); $rt = $r($owner, 'POST', "/v1/mall/orders/$oid/approve", []);
$check($rt[0] === 200 && $stock() === [10, 0] && $r($a, 'GET', '/v1/mall/gifts')[1]['sent'][0]['state'] === 'returned', '반품하면 재고가 한 번 돌아옴');

// 끝나는 길마다 한 번만
$one = function () use ($send) { return $send(['qty' => 1, 'expectTotal' => 13000])[1]['id']; };
$x = $one(); $check($stock() === [9, 1] && $r($b, 'POST', "/v1/mall/gifts/$x/decline")[1]['state'] === 'declined' && $r($b, 'POST', "/v1/mall/gifts/$x/decline")[0] === 409 && $r($a, 'POST', "/v1/mall/gifts/$x/cancel")[0] === 409 && $stock() === [10, 0], '거절: 한 번만 돌아옴');
$x = $one(); $check($r($a, 'POST', "/v1/mall/gifts/$x/cancel")[1]['state'] === 'canceled' && $r($b, 'POST', "/v1/mall/gifts/$x/accept", ['zip' => '06236'])[1]['code'] === 'GIFT_DONE' && $stock() === [10, 0], '취소: 한 번만 돌아옴');
$x = $one(); $db->run('UPDATE kg_mall_gifts SET until_ms = 1 WHERE id = ?', [$x]);
$check($r($b, 'POST', "/v1/mall/gifts/$x/accept", ['zip' => '06236'])[1]['code'] === 'GIFT_DONE' && MallGifts::expire($db) === 1 && MallGifts::expire($db) === 0 && $stock() === [10, 0], '만료: 지난 것은 못 받고 한 번만 돌아옴');
$x = $one(); $o = $r($b, 'POST', "/v1/mall/gifts/$x/accept", ['zip' => '06236'])[1]['orderId'];
$check($r($owner, 'POST', "/v1/mall/orders/$o/cancel", [])[0] === 200 && $stock() === [10, 0] && MallGifts::expire($db) === 0 && $r($a, 'GET', '/v1/mall/gifts')[1]['sent'][0]['state'] === 'stopped', '가게 취소: 한 번만 돌아옴');
$check($send()[1]['code'] === 'GIFT_LIMIT' && $r($a, 'GET', '/v1/mall/gifts')[1]['left'] === 0 && $stock() === [10, 0], '하루 다섯 번까지');
$db->run('UPDATE kg_mall_gifts SET created_ms = created_ms - 172800000 WHERE sender = ?', [$aId]);

// 받지 않기, 선물 못 하는 상품
$check($r($b, 'POST', '/v1/mall/gifts/receiving', ['off' => true])[1]['off'] === true && $send()[1]['code'] === 'GIFT_CLOSED' && $r($b, 'POST', '/v1/mall/gifts/receiving', ['off' => false])[0] === 200, '선물을 받지 않는 회원');
$db->run('UPDATE kg_mall_items SET data = ? WHERE id = ?', [json_encode(['gift' => false] + $p, JSON_UNESCAPED_UNICODE), $item]); $check($send()[1]['code'] === 'NOT_GIFT', '선물 가능이 아니면 거절');
$db->run('UPDATE kg_mall_items SET data = ? WHERE id = ?', [json_encode($p, JSON_UNESCAPED_UNICODE), $item]);
$check(!isset(Kkb\Services\MallRules::product(['category' => '식품', 'gift' => 'true'])['gift']), '선물 가능은 참일 때만');
try { Kkb\Services\MallRules::checkOpen(['category' => '서비스·이용권', 'categoryPath' => ['서비스·이용권']] + $p, [['t' => 'line']]); $check(false, '이용권 선물 거절'); } catch (Kkb\Http\ApiError) { $check(true, '이용권 선물 거절'); }

// 탈퇴
$x = $one(); $y = $send(['to' => $cMx, 'qty' => 1, 'expectTotal' => 13000])[1]['id']; $check($stock() === [8, 2], '둘을 보냄');
$check($r($c, 'POST', '/v1/me/withdraw', ['confirm' => '탈퇴'])[0] === 200 && $stock() === [9, 1] && $db->one('SELECT state, card FROM kg_mall_gifts WHERE id = ?', [$y]) === ['state' => 'declined', 'card' => ''], '받는 사람이 탈퇴하면 돌아옴');
$o = $r($b, 'POST', "/v1/mall/gifts/$x/accept", ['zip' => '06236'])[1]['orderId'];
$check($r($a, 'POST', '/v1/me/withdraw', ['confirm' => '탈퇴'])[1]['code'] === 'ACTIVE_GIFT', '배송 중인 선물이 있으면 보낸 사람은 탈퇴 못 함');
$r($owner, 'POST', "/v1/mall/orders/$o/cancel", []); $z = $one();
$check($r($a, 'POST', '/v1/me/withdraw', ['confirm' => '탈퇴'])[0] === 200 && $stock() === [10, 0] && !$db->one('SELECT 1 FROM kg_mall_gifts WHERE sender = ?', [$aId]) && $r($b, 'GET', '/v1/mall/gifts')[1]['got'][0]['from'] === '', '보낸 사람이 탈퇴하면 돌아오고 번호가 지워짐');
echo "mall-gifts: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
