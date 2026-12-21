<?php
declare(strict_types=1);
// run-api.sh가 만든 격리 DB와 가상 톡 회원으로 App 요청 전체를 검사한다.
require __DIR__ . '/../src/autoload.php';

use Kkb\App;
use Kkb\Auth\GuestCookieAuth;
use Kkb\Config;
use Kkb\Coupons\KgCouponClient;
use Kkb\Db;
use Kkb\Http\Request;
use Kkb\Services\Game;

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$database = $db->one('SELECT DATABASE() db')['db'];
if (!preg_match('/(?:^|_)test(?:_|$)/i', $database)) throw new RuntimeException('Use an isolated test database');
$origin = 'https://talk.test';
$auth = new GuestCookieAuth($db, str_repeat('m', 40), $origin, '/api', true);
$config = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
(new ReflectionProperty(Config::class, 'values'))->setValue($config, array_replace_recursive(
    Config::DEFAULTS, ['features' => ['shoporders' => 1], 'rateLimitPerMinute' => 10000]
));
$app = new App($db, $auth, new KgCouponClient($db, 3), false, $config);
if (($argv[1] ?? '') === '--race') {
    echo "READY\n";
    fflush(STDOUT);
    [$cookie, $path] = json_decode(stream_get_contents(STDIN), true, 512, JSON_THROW_ON_ERROR);
    $headers = ['origin' => $origin, 'cookie' => $cookie, 'idempotency-key' => Game::uuid()];
    [$status] = $app->handle(new Request('POST', $path, $headers, '{}'));
    echo $status;
    exit;
}
$checks = 0;
$check = function (bool $ok, string $label) use (&$checks): void {
    if (!$ok) throw new RuntimeException($label);
    ++$checks;
};
$user = function (string $name, bool $linked = true) use ($db, $origin, $auth): array {
    [$id, $cookie] = $auth->issue(new Request('POST', '/v1/auth/guest', ['origin' => $origin], ''));
    $mx = "@$name" . bin2hex(random_bytes(6)) . ':talk.test';
    if ($linked) $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', [$mx, $id]);
    return [$id, explode(';', $cookie)[0], $mx];
};
[$sellerId, $seller, $sellerMx] = $user('seller');
[$buyerId, $buyer] = $user('buyer');
[$otherId, $other, $recipient] = $user('other');
[, $guest] = $user('guest', false);
$call = function (string $cookie, string $path, ?array $body = null, int $expected = 200, ?string $key = null, array $query = []) use ($app, $origin, $check): array {
    $method = $body === null ? 'GET' : 'POST';
    $headers = ['origin' => $origin, 'cookie' => $cookie, 'idempotency-key' => $key ?? Game::uuid()];
    [$status, $data] = $app->handle(new Request($method, $path, $headers, $body === null ? '' : json_encode((object) $body), $query));
    $check($status === $expected, "$method $path expected $expected, got $status " . ($data['code'] ?? ''));
    return $data;
};
$room = '!' . Game::uuid() . ':talk.test';
$shopBody = ['room'=>$room, 'name'=>'Test shop', 'biz'=>'retail'];
$app->admin->talk = new \Kkb\Services\TalkRelay('https://example.invalid/', str_repeat('k',32));
$app->admin->talk->fetch = fn () => [200, ['roomId'=>$room,'creator'=>$sellerMx,'room_type'=>'com.kkakkabatalk.shop']];
$call($other, '/v1/talk-shops', $shopBody, 404);
$call($seller, '/v1/talk-shops', ['phone'=>'private'] + $shopBody, 400);
$shop = $call($seller, '/v1/talk-shops', $shopBody)['shop'];
$check($call($seller, '/v1/talk-shops', $shopBody)['shop'] === $shop, 'Duplicate room');
$base = '/v1/shop-orders';
$body = ['shop' => $shop, 'channel' => 'parcel', 'tip' => 3000, 'total' => 7000,
    'lines' => [['goods' => 'item1', 'name' => '사과', 'price' => 2000, 'qty' => 2]]];
$call('', $base, null, 401);
$call($guest, $base, null, 403);
$call($buyer, $base, $body, 422, '');
$call($buyer, $base, ['address' => 'private'] + $body, 400);
$check($call($buyer, $base, ['total' => 1] + $body, 409)['code'] === 'PRICE_CHANGED', '가격 변경');
$key = Game::uuid();
$created = $call($buyer, $base, $body, 200, $key);
$check($created['state'] === 'placed' && $created === $call($buyer, $base, $body, 200, $key), '생성 재시도');
$check($call($buyer, $base, ['channel' => 'delivery'] + $body, 409, $key)['code'] === 'IDEMPOTENCY_CONFLICT', '다른 본문');
$id = $created['id'];
$path = "$base/$id";
$call($other, $path, null, 404);
$call($other, "$path/cancel", [], 404);
$call($buyer, "$path/accept", [], 409);
$call($seller, "$path/cancel", [], 409);
$check(count($call($buyer, $base, query: ['as' => 'buyer'])['orders']) === 1, '한 번만 생성');
$check($call($other, $base, query: ['as' => 'seller'])['orders'] === [], '타 판매자 차단');
$key = Game::uuid();
$accepted = $call($seller, "$path/accept", [], 200, $key);
$check($accepted === $call($seller, "$path/accept", [], 200, $key), '수락 재시도');
$check(count($call($buyer, $path)['log']) === 2, '변경 내역 중복 방지');
$call($seller, "$path/ship", [], 400);
$invoice = ['carrier' => 'cj', 'no' => '0012345678'];
$call($seller, "$path/ship", $invoice);
$call($buyer, "$path/cancel", [], 409);
$check($call($buyer, $path)['parcel'] === $invoice, '일반 배송 조회');
$call($seller, "$path/done", []);
$call($buyer, "$path/return", ['reason' => '파손']);
$check($call($seller, "$path/approve", [])['refunded'] === 7000, '반품 금액');
$call($seller, "$path/approve", [], 409);
// 격리 DB에서만 쓰는 관리자 세션
$app->admin->user = 'qa';
$app->admin->secret = bin2hex(random_bytes(24));
$app->admin->passHash = password_hash(bin2hex(random_bytes(12)), PASSWORD_DEFAULT);
$app->admin->totpSecret = bin2hex(random_bytes(12));
$enc = fn($raw)=>rtrim(strtr(base64_encode($raw), '+/', '-_'), '=');
$payload = $enc(json_encode(['u'=>'qa','exp'=>time()+60,'h'=>substr(hash('sha256',$app->admin->passHash),0,12)]));
$adminCookie = 'kg_admin='.$payload.'.'.$enc(hash_hmac('sha256','admin|'.$payload,$app->admin->secret,true));
$visibility = fn($hide,$key)=>$app->handle(new Request('POST','/v1/admin/shop-orders/gift-visibility',
    ['origin'=>$origin,'cookie'=>$adminCookie,'x-kg-admin'=>'1','idempotency-key'=>$key],
    json_encode(['shop'=>$shop,'goods'=>'item1','hidden'=>$hide])));
$k = Game::uuid();
$check($visibility(true,'')[0]===422 && $visibility(true,$k)[0]===200,'상품 숨김 요청 번호');
$check($call($buyer,"$base/hidden-gifts",null,200,null,['shop'=>$shop])['goods']===['item1'],'숨긴 상품 목록');
$check($call($buyer,$base,['channel'=>'gift','gift'=>$recipient]+$body,409)['code']==='GIFT_HIDDEN','숨긴 상품 선물 차단');
$check($visibility(false,Game::uuid())[0]===200 && $visibility(true,$k)[0]===200,'숨김 취소 후 이전 요청 재시도');
$call($buyer,'/v1/admin/reward-blocks',null,401);
$check(isset($call($adminCookie,'/v1/admin/reward-blocks')['rows']),'관리자 차단 목록');
$gift = $call($buyer, $base, ['channel' => 'gift', 'gift' => $recipient] + $body);
$giftPath = "$base/{$gift['id']}";
$call($seller, "$giftPath/accept", []);
$invoice['no'] = '0098765432';
$call($seller, "$giftPath/ship", $invoice);
$check($call($seller, $giftPath)['parcel'] === $invoice, '가게는 선물 송장 조회');
$check(!str_contains(json_encode($call($buyer, $giftPath)), $invoice['no']), '보낸 사람 상세 송장 숨김');
$check(!str_contains(json_encode($call($buyer, $base, query: ['as' => 'buyer'])), $invoice['no']), '보낸 사람 목록 송장 숨김');
$call($seller, "$giftPath/done", []);
$summary = $call($seller, "$base/summary", query: ['shop' => $shop, 'month' => gmdate('Ym', intdiv($db->nowMs(), 1000) + 32400)]);
$stats = $summary['rows'][0]['channels'];
$check($stats['parcel']['back'] === 7000 && $stats['parcel']['won'] === 0 && $stats['parcel']['n'] === 0, '반품은 매출에서 제외');
$check($stats['gift']['won'] === 7000 && $stats['gift']['n'] === 1 && $stats['gift']['back'] === 0, '선물 매출');

foreach (['delivery','trip'] as $channel) {
    $extra = $call($buyer,$base,['channel'=>$channel]+$body);
    $listing = $call($adminCookie,'/v1/admin/shop-orders',query:['shop'=>$shop,'channel'=>$channel]);
    $check($listing['orders'][0]['id']===$extra['id'] && $listing['orders'][0]['buyer']==='bu***','관리자 유형별 조회와 구매자 가림');
    $call($buyer,"$base/{$extra['id']}/cancel",[]);
}
$beforeViews = (int)$db->one("SELECT COUNT(*) n FROM kg_admin_audit WHERE action='shop-order.view'")['n'];
$detail = $call($adminCookie,"/v1/admin/shop-orders/{$gift['id']}");
$check($detail['buyer']==='bu***' && (int)$db->one("SELECT COUNT(*) n FROM kg_admin_audit WHERE action='shop-order.view'")['n']===$beforeViews+1,'관리자 상세 조회 감사');
$returns = $call($adminCookie,'/v1/admin/shop-orders',query:['shop'=>$shop,'state'=>'refunded']);
$check($returns['orders'][0]['refunded']===7000,'관리자 반품 조회');
$gifts = Kkb\Services\AdminOrderList::page($db, ['source'=>'talk','channel'=>'gift','limit'=>'1']);
$check(count($gifts['rows']) === 1 && $gifts['rows'][0]['channel'] === 'gift', '통합 조회 선물');
$check(!array_intersect(['buyer_id','recipient_id','parcel_no'],array_keys($gifts['rows'][0])), '개인 정보 최소화');
// Both workers have connected to the test DB before either request starts.
$race = $call($buyer, $base, $body);
$racePath = "$base/{$race['id']}";
$workers = [];
foreach (['accept' => $seller, 'cancel' => $buyer] as $action => $cookie) {
    $proc = proc_open([PHP_BINARY, __FILE__, '--race'], [['pipe','r'], ['pipe','w'], STDERR], $pipes);
    if (!is_resource($proc)) throw new RuntimeException('Worker start failed');
    $workers[$action] = [$proc, $pipes, $cookie];
}
foreach ($workers as [, $pipes]) {
    if (trim((string) fgets($pipes[1])) !== 'READY') throw new RuntimeException('Worker connection failed');
}
foreach ($workers as $action => [, $pipes, $cookie]) {
    fwrite($pipes[0], json_encode([$cookie, "$racePath/$action"]));
    fclose($pipes[0]);
}
$results = [];
foreach ($workers as $action => [$proc, $pipes]) {
    $results[$action] = (int) stream_get_contents($pipes[1]);
    fclose($pipes[1]);
    $check(proc_close($proc) === 0, "Worker exit $action");
}
// An accepted parcel may still be canceled before shipment, but not vice versa.
$after = $call($buyer, $racePath);
$check($after['state'] === 'canceled' && $results['cancel'] === 200, '동시 취소 확정');
$events = array_column($after['log'], 'do');
$check(($events === ['place','accept','cancel'] && $results['accept'] === 200)
    || ($events === ['place','cancel'] && $results['accept'] === 409), '동시 수락과 취소의 기록 순서');

foreach (['accepted','cooking'] as $stage) {
    $testOrder=$call($buyer,$base,['channel'=>'delivery']+$body);
    $testPath="$base/{$testOrder['id']}";
    $call($seller,"$testPath/accept",[]);
    if ($stage==='cooking') $call($seller,"$testPath/cook",[]);
    $call($other,"$testPath/cancel",[],404);
    $check($call($seller,"$testPath/cancel",[])['state']==='canceled',"seller cancel $stage");
    $call($seller,"$testPath/cancel",[],409);
}
for ($i = 0; $i < 20; ++$i) $call($buyer, $base, $body);
$call($buyer, $base, $body, 429);
$check(count($call($seller, $base, query: ['as' => 'seller', 'shop' => $shop, 'state' => 'placed'])['orders']) === 20, '대기 주문 한도');
$now = $db->nowMs();
$seed = "INSERT INTO kg_shop_orders (shop_id,buyer_id,channel,state,lines_json,tip,total,created_ms,updated_ms)
         VALUES (?,?, 'parcel','canceled','[]',0,0,?,?)";
$db->tx(function () use ($db, $seed, $shop, $buyerId, $now) {
    $insert = $db->pdo->prepare($seed);
    $count = (int) $db->one('SELECT COUNT(*) n FROM kg_shop_orders WHERE shop_id=?', [$shop])['n'];
    for ($i = $count; $i < 999; ++$i) $insert->execute([$shop, $buyerId, $now, $now]);
});
$call($other, $base, $body);
$call($other, $base, $body, 429);
$filter = ['as' => 'seller', 'shop' => $shop, 'channel' => 'parcel'];
$page1 = $call($seller, $base, query: $filter);
$page2 = $call($seller, $base, query: ['before' => (string) $page1['before']] + $filter);
$check(count($page1['orders']) === 50 && count($page2['orders']) === 50
    && !array_intersect(array_column($page1['orders'], 'id'), array_column($page2['orders'], 'id')), '목록 페이지 중복 없음');
echo "Shop order DB: $checks checks passed\n";
