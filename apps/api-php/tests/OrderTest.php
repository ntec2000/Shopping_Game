<?php
declare(strict_types=1);
// --unit은 DB·네트워크 없이 실행. 기본 실행은 run-api.sh가 준비한 폐기용 DB를 쓴다.
require __DIR__ . '/../src/autoload.php';

use Kkb\App;
use Kkb\Auth\GuestCookieAuth;
use Kkb\Config;
use Kkb\Coupons\KgCouponClient;
use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Http\Request;
use Kkb\Services\Admin;
use Kkb\Services\Orders;
use Kkb\Services\Withdraw;

$pass = 0; $fail = 0;
$check = function (bool $ok, string $name) use (&$pass, &$fail): void {
    if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; }
};
$error = function (callable $fn, string $code) use ($check): void {
    try { $fn(); $check(false, $code); }
    catch (ApiError $e) { $check($e->codeName === $code, $code); }
};
$now = 1800000000000;
foreach ([1_800_000, 1_800_001, 604_799_999, 604_800_000] as $delta) {
    foreach ([$now + $delta, Db::iso($now + $delta)] as $time) $check(Orders::pickupTime($time, $now) === $now + $delta, '픽업 시각 양쪽 경계 포함');
}
foreach ([$now + 1_799_999, $now + 604_800_001, (string) ($now + 3600000), 1.8e12, null, [], true,
    'tomorrow', '2027-02-30T10:00:00Z', '2027-01-15T25:00:00Z', '2027-01-15T10:00:00', '2027-01-15T10:00:00Z trailing'] as $time) {
    $error(fn () => Orders::pickupTime($time, $now), 'BAD_PICKUP_TIME');
}
$offset = (new DateTimeImmutable(Db::iso($now + 3600000)))->setTimezone(new DateTimeZone('Asia/Seoul'))->format('Y-m-d\TH:i:s.vP');
$check(Orders::pickupTime($offset, $now) === $now + 3600000, '한국 시간 ISO를 UTC로 변환');
$cfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
(new ReflectionProperty(Config::class, 'values'))->setValue($cfg, array_replace_recursive(Config::DEFAULTS, ['features' => ['mall' => 1], 'rateLimitPerMinute' => 10000]));
$fake = (new ReflectionClass(Db::class))->newInstanceWithoutConstructor();
$error(fn () => (new Orders($fake, Config::defaults()))->create('test', []), 'FEATURE_OFF');
$check(Config::defaults()->get('features.mall') === 0 && isset(Admin::FEATURES['features.mall']), '기본 꺼짐·관리자 스위치');
$base = ['storeId' => 'test', 'lines' => [['itemId' => 'item', 'qty' => 1]], 'expectTotal' => 1000, 'pickupAt' => $now + 3600000, 'method' => 'store'];
$service = new Orders($fake, $cfg);
foreach (['phone', 'name', 'address', 'points', 'coupon'] as $field) $error(fn () => $service->create('test', $base + [$field => '거절']), 'UNKNOWN_FIELD');
foreach (['card', 'cash', null] as $method) $error(fn () => $service->create('test', array_replace($base, ['method' => $method])), 'BAD_METHOD');
foreach ([[], array_fill(0, 21, ['itemId' => 'item', 'qty' => 1]), ['a' => ['itemId' => 'item', 'qty' => 1]]] as $lines) {
    $error(fn () => $service->create('test', array_replace($base, ['lines' => $lines])), 'BAD_ORDER');
}
foreach ([0, 11, '1', 1.5, true] as $qty) $error(fn () => $service->create('test', array_replace($base, ['lines' => [['itemId' => 'item', 'qty' => $qty]]])), 'BAD_LINES');
$error(fn () => $service->create('test', array_replace($base, ['lines' => [['itemId' => 'item', 'qty' => 1, 'unit' => 1]]])), 'UNKNOWN_FIELD');
$check(isset(Withdraw::KEEP['kg_store_orders.user_id']), '탈퇴 회원 칸 등록');
echo "order unit: $pass passed, $fail failed\n";
if (($argv[1] ?? '') === '--unit') exit($fail ? 1 : 0);
if (!getenv('KG_DB_DSN')) { echo "SKIP: KG_DB_DSN 없음. DB 통합 시험은 실행하지 않았습니다.\n"; exit(2); }

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$origin = 'https://example.invalid';
$auth = new GuestCookieAuth($db, bin2hex(random_bytes(24)), $origin);
$app = new App($db, $auth, new KgCouponClient($db, 3), false, $cfg);
$off = new App($db, $auth, new KgCouponClient($db, 3), false, Config::defaults());
$guest = function () use ($auth, $origin): array {
    [$id, $cookie] = $auth->issue(new Request('POST', '/v1/auth/guest', ['origin' => $origin], ''));
    return ['id' => $id, 'cookie' => explode(';', $cookie)[0]];
};
$me = $guest(); $you = $guest(); $old = $guest();
$req = function (array $user, string $method, string $path, array $body = [], ?string $key = null, ?App $target = null) use ($app, $origin): array {
    return ($target ?? $app)->handle(new Request($method, $path, ['origin' => $origin, 'cookie' => $user['cookie'], 'idempotency-key' => $key ?? bin2hex(random_bytes(12))], json_encode($body ?: new stdClass())));
};
$sid = 'ord' . bin2hex(random_bytes(4)); $sid2 = 'ord' . bin2hex(random_bytes(4));
foreach ([$sid, $sid2] as $s) {
    $db->run("INSERT INTO kg_stores (id, owner_id, name, type, status) VALUES (?, ?, '픽업 시험 매장', 'cafe', 'APPROVED')", [$s, Admin::OWNER]);
    foreach ([1 => 1000, 2 => 2000] as $i => $price) $db->run('INSERT INTO kg_store_items (id, store_id, name, price) VALUES (?, ?, ?, ?)', ["$s-$i", $s, "상품$i", $price]);
}
$app->owner->secret = bin2hex(random_bytes(24));
$ownerCode = $app->owner->issueKey($sid)['storeCode']; $otherCode = $app->owner->issueKey($sid2)['storeCode'];
$own = function (string $method, string $path, ?string $key = null, ?string $code = null, array $body = []) use ($app, $ownerCode): array {
    return $app->handle(new Request($method, '/v1/owner/orders' . $path, ['x-kg-store' => $code ?? $ownerCode, 'idempotency-key' => $key ?? bin2hex(random_bytes(12))], json_encode($body ?: new stdClass())));
};
$app->admin->user = 'orders-' . bin2hex(random_bytes(4));
$password = bin2hex(random_bytes(16)); $app->admin->passHash = password_hash($password, PASSWORD_DEFAULT);
$app->admin->totpSecret = 'JBSWY3DPEHPK3PXP'; $app->admin->secret = bin2hex(random_bytes(24));
$login = $app->handle(new Request('POST', '/v1/admin/login', ['x-kg-admin' => '1'], json_encode(['user' => $app->admin->user, 'password' => $password, 'otp' => Admin::totp($app->admin->totpSecret, intdiv(time(), 30))])));
$check($login[0] === 200, '관리자 기존 인증');
$adminCookie = explode(';', $login[2]['Set-Cookie'] ?? '')[0];
$adm = function (string $method, string $path, ?string $key = null, array $query = []) use ($app, $adminCookie): array {
    return $app->handle(new Request($method, '/v1/admin/orders' . $path, ['cookie' => $adminCookie, 'x-kg-admin' => '1', 'idempotency-key' => $key ?? ''], '{}', $query));
};
$body = ['storeId' => $sid, 'lines' => [['itemId' => "$sid-1", 'qty' => 1], ['itemId' => "$sid-1", 'qty' => 2], ['itemId' => "$sid-2", 'qty' => 1]],
    'expectTotal' => 5000, 'pickupAt' => $db->nowMs() + 3600000, 'method' => 'store'];
$create = fn (array $u, array $replace = [], ?string $key = null) => $req($u, 'POST', '/v1/orders', array_replace($body, $replace), $key);
$count = fn () => (int) $db->one('SELECT COUNT(*) n FROM kg_store_orders WHERE store_id IN (?, ?)', [$sid, $sid2])['n'];

$check($req($me, 'POST', '/v1/orders', $body, null, $off)[1]['code'] === 'FEATURE_OFF', '꺼진 기능');
$bad = $create($me, ['expectTotal' => 1]);
$check($bad[0] === 409 && $bad[1]['code'] === 'PRICE_CHANGED' && $count() === 0, '금액 위조와 롤백');
$check($create($me, ['lines' => [['itemId' => "$sid2-1", 'qty' => 1]], 'expectTotal' => 1000])[0] === 404, '다른 매장 상품');
$db->run("UPDATE kg_stores SET status = 'PENDING' WHERE id = ?", [$sid]);
$check($create($me)[0] === 404, '미승인 매장');
$db->run("UPDATE kg_stores SET status = 'APPROVED' WHERE id = ?", [$sid]);
foreach ([[$sid . '-1', $sid . '-1'], [$sid . '-1', strtoupper($sid . '-1')]] as $ids) {
    $check($create($me, ['lines' => [['itemId' => $ids[0], 'qty' => 6], ['itemId' => $ids[1], 'qty' => 5]], 'expectTotal' => 11000])[1]['code'] === 'BAD_LINES', '같은 상품 합산 10개 제한');
}
foreach ([$db->nowMs() + 1799000, $db->nowMs() + 604810000] as $time) $check($create($me, ['pickupAt' => $time])[1]['code'] === 'BAD_PICKUP_TIME', 'DB 시각 기준 경계 밖');
$key = bin2hex(random_bytes(12)); $created = $create($me, [], $key); $order = $created[1]; $id = $order['id'] ?? '';
$check($created[0] === 200 && $order['total'] === 5000 && $order['summary'] === '상품1 외 1개'
    && count($order['lines']) === 2 && $order['lines'][0] === ['itemId' => "$sid-1", 'name' => '상품1', 'unit' => 1000, 'qty' => 3, 'sum' => 3000]
    && preg_match('/^\d{4}$/D', $order['pickupCode']) === 1, '주문 계약·상품 합산·서버 금액·픽업 번호');
$check($create($me, [], $key) === $created && $count() === 1, '멱등 재시도 주문 한 건');
$check($create($me, ['expectTotal' => 0], $key)[1]['code'] === 'IDEMPOTENCY_CONFLICT', '멱등 키 본문 충돌');
$check($req($you, 'GET', '/v1/orders')[1]['rows'] === [], '다른 회원 목록 차단');
$check($req($you, 'POST', "/v1/orders/$id/cancel")[0] === 404, '남의 주문 취소 404');
$check($own('POST', "/$id/accept", null, $otherCode)[0] === 404 && $own('GET', '', null, $otherCode)[1]['rows'] === [], '다른 매장 접근 차단');
$check($app->handle(new Request('GET', '/v1/owner/orders', [], ''))[0] === 401, '사장님 인증 필수');
$check($app->handle(new Request('GET', '/v1/admin/orders', [], ''))[0] === 401, '관리자 인증 필수');
$check($app->handle(new Request('POST', "/v1/admin/orders/$id/accept", ['cookie' => $adminCookie], '{}'))[0] === 403, '관리자 변경 헤더 필수');
$check($own('POST', "/$id/accept", '')[1]['code'] === 'IDEMPOTENCY_KEY_REQUIRED', '사장님 멱등 키 필수');
$check($own('POST', "/$id/ready")[1]['code'] === 'BAD_STATUS', 'placed에서 ready 금지');
$key = bin2hex(random_bytes(12)); $accepted = $own('POST', "/$id/accept", $key);
$check($accepted[1]['status'] === 'accepted' && $own('POST', "/$id/accept", $key) === $accepted, '접수와 사장님 멱등');
$check($own('POST', "/$id/ready", $key)[1]['code'] === 'IDEMPOTENCY_CONFLICT', '사장님 키 경로 충돌');
$check($own('POST', "/$id/picked")[1]['code'] === 'BAD_STATUS', 'accepted에서 picked 금지');
$check($own('POST', "/$id/ready")[1]['status'] === 'ready', '준비 완료');
$check($req($me, 'POST', "/v1/orders/$id/cancel")[1]['code'] === 'BAD_STATUS', '손님 ready 취소 금지');
$check($own('POST', "/$id/cancel")[1]['code'] === 'BAD_STATUS', '매장 ready 취소 금지');
$check($own('POST', "/$id/picked")[1]['status'] === 'picked', '수령 완료');
$check($own('POST', "/$id/noshow")[1]['code'] === 'BAD_STATUS', '완료 뒤 이동 금지');

$db->run("UPDATE kg_store_items SET name = '바뀐 상품', price = 9999 WHERE id = ?", ["$sid-1"]);
$saved = $req($me, 'GET', '/v1/orders')[1]['rows'][0];
$check($saved === array_replace($order, ['status' => 'picked']), '상품 변경 뒤에도 주문 스냅샷 유지');
$db->run("UPDATE kg_store_items SET name = '상품1', price = 1000 WHERE id = ?", ["$sid-1"]);
foreach (['placed', 'accepted'] as $state) {
    $oid = $create($me)[1]['id'];
    if ($state === 'accepted') $own('POST', "/$oid/accept");
    $cancelKey = bin2hex(random_bytes(12));
    $canceled = $req($me, 'POST', "/v1/orders/$oid/cancel", [], $cancelKey);
    $check($canceled[1]['status'] === 'canceled' && $req($me, 'POST', "/v1/orders/$oid/cancel", [], $cancelKey) === $canceled, "손님 $state 취소·멱등");
}
$oid = $create($me)[1]['id']; $adminKey = bin2hex(random_bytes(12));
$check($adm('POST', "/$oid/accept", $adminKey)[0] === 200 && json_encode($adm('POST', "/$oid/accept", $adminKey)[1]) === '{}', '관리자 빈 객체 응답·멱등');
$check((int) $db->one("SELECT COUNT(*) n FROM kg_admin_audit WHERE action = 'order.accept' AND JSON_UNQUOTE(JSON_EXTRACT(detail, '$.id')) = ?", [$oid])['n'] === 1, '관리자 감사 한 번');
$check($adm('POST', "/$oid/picked")[1]['code'] === 'BAD_STATUS', '관리자 잘못된 이동');
$check($adm('POST', "/$oid/ready")[0] === 200 && $adm('POST', "/$oid/noshow")[0] === 200, '관리자 기존 화면 키 생략·미수령 처리');
$rows = $adm('GET', '', null, ['status' => 'noshow'])[1]['rows'];
$mine = array_values(array_filter($rows, fn ($r) => $r['id'] === $oid));
$check(count($mine) === 1 && array_keys($mine[0]) === ['id', 'storeId', 'storeName', 'summary', 'total', 'pickupAt', 'status'], '관리자 필터·필드 제한');
$check($adm('GET', '', null, ['status' => ['placed']])[0] === 422, '관리자 필터 잘못된 타입');

$active = [];
for ($i = 0; $i < 5; $i++) $active[] = $create($me, ['pickupAt' => Db::iso($db->nowMs() + 3600000)])[1];
$check(count(array_unique(array_column($active, 'pickupCode'))) === 5, '진행 중 픽업 번호 중복 없음');
$check($create($me)[1]['code'] === 'ORDER_LIMIT', '진행 중 6건 차단');
$own('POST', '/' . $active[1]['id'] . '/accept');
$own('POST', '/' . $active[2]['id'] . '/accept'); $own('POST', '/' . $active[2]['id'] . '/ready');
$check($req($me, 'GET', '/v1/orders', [], null, $off)[0] === 200, '꺼져도 기존 주문 조회');
$check($req($me, 'POST', '/v1/orders/' . $active[3]['id'] . '/cancel', [], null, $off)[1]['status'] === 'canceled', '꺼져도 기존 주문 취소');
$otherOrder = $create($you)[1]; $oldOrder = $create($old)[1];
$db->tx(fn () => $app->link->mergeInto($old['id'], $me['id'], '주문 시험 합침'));
$check($db->one('SELECT user_id FROM kg_store_orders WHERE id = ?', [$oldOrder['id']])['user_id'] === $me['id'], '계정 합치기 주문 이동');
$check($req($old, 'GET', '/v1/orders')[0] === 401, '합친 옛 계정 인증 무효');
$check($req($me, 'POST', '/v1/me/withdraw', ['confirm' => '탈퇴', 'check' => true])[0] === 200
    && $db->one('SELECT user_id FROM kg_store_orders WHERE id = ?', [$id])['user_id'] === $me['id'], '탈퇴 사전 확인은 보존');
$withdraw = $req($me, 'POST', '/v1/me/withdraw', ['confirm' => '탈퇴']);
$check($withdraw[0] === 200, '탈퇴 성공');
$check((int) $db->one('SELECT COUNT(*) n FROM kg_store_orders WHERE user_id IN (?, ?)', [$me['id'], $old['id']])['n'] === 0, '탈퇴 원래 회원 번호 제거');
foreach ([$active[0], $active[1], $active[2], $oldOrder] as $o) {
    $row = $db->one('SELECT user_id, status FROM kg_store_orders WHERE id = ?', [$o['id']]);
    $check($row['status'] === 'canceled' && preg_match('/^[a-f0-9-]{36}$/D', $row['user_id']) === 1, '탈퇴 진행 중 취소·무작위 번호');
}
$check($db->one('SELECT status FROM kg_store_orders WHERE id = ?', [$id])['status'] === 'picked', '탈퇴 완료 주문 상태 보존');
$check($db->one('SELECT user_id, status FROM kg_store_orders WHERE id = ?', [$otherOrder['id']]) === ['user_id' => $you['id'], 'status' => 'placed'], '다른 회원 주문 보존');
$check($own('GET', '')[0] === 200 && $req($me, 'GET', '/v1/orders')[0] === 401, '탈퇴 뒤 매장 기록 유지·옛 인증 차단');
$check((int) $db->one('SELECT COUNT(*) n FROM kg_reward_ledger WHERE user_id = ?', [$you['id']])['n'] === 0
    && (int) $db->one('SELECT COUNT(*) n FROM kg_coupon_exchange_orders WHERE user_id = ?', [$you['id']])['n'] === 0, '주문으로 포인트·할인권 사용 없음');

// 목록 상한은 다른 시험 자료 없이 이 회원의 종료 주문으로 확인한다.
$seed = $otherOrder;
$db->run("UPDATE kg_store_orders SET status = 'canceled' WHERE id = ?", [$seed['id']]);
for ($i = 0; $i < 55; $i++) $db->run("INSERT INTO kg_store_orders (id,user_id,store_id,store_name,lines_json,total,pickup_at,pickup_code,status,created_at) VALUES (?,?,?,?,?,?,?,?,'picked',?)",
    [bin2hex(random_bytes(16)), $you['id'], $sid, '픽업 시험 매장', json_encode($seed['lines']), $seed['total'], Db::msToDt($db->nowMs() + 3600000), '0000', Db::msToDt($db->nowMs() + $i * 1000)]);
$listed = $req($you, 'GET', '/v1/orders')[1]['rows'];
$times = array_column($listed, 'createdAt'); $sorted = $times; rsort($sorted);
$check(count($listed) === 50 && $times === $sorted, '최근 50건 내림차순');
foreach ([$sid, $sid2] as $s) {
    $db->run('DELETE FROM kg_store_orders WHERE store_id = ?', [$s]);
    $db->run('DELETE FROM kg_store_items WHERE store_id = ?', [$s]);
    $db->run('DELETE FROM kg_stores WHERE id = ?', [$s]);
}
echo "order total: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
