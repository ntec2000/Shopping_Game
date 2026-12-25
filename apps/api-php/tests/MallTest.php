<?php
declare(strict_types=1);
// 입점 쇼핑몰 (docs/API-MALL.md, in-process). tests/run-api.sh가 DB를 준비한 뒤 실행.
require __DIR__ . '/../src/autoload.php';

use Kkb\Services\MallShipping;
use Kkb\App;
use Kkb\Auth\GuestCookieAuth;
use Kkb\Config;
use Kkb\Coupons\KgCouponClient;
use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Http\Request;
use Kkb\Services\{Game, MallRules};

$fail = 0; $pass = 0; $n = 0;
$check = function (bool $ok, string $name) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; } };

// 1) 규칙 (DB 없이)
$H = 3_600_000; $sat = strtotime('2026-12-19T20:00:00+09:00') * 1000; // 토요일 저녁 8시
$s = ['open' => 600, 'close' => 1260, 'offDays' => [0]];
$check(MallRules::pickupFrom($s, 30, $sat) === $sat + $H / 2, '닫기 전이면 오늘');
$check(MallRules::pickupFrom($s, 90, $sat) === strtotime('2026-12-21T10:30:00+09:00') * 1000, '남은 준비는 쉬는 일요일을 건너 월요일에');
$check(MallRules::pickupFrom(['offDays' => [0, 1, 2, 3, 4, 5, 6]] + $s, 30, $sat) === null, '늘 쉬면 없음');
$check(MallRules::openAt($s, $sat) && !MallRules::openAt($s, $sat + 2 * $H) && !MallRules::openAt($s, $sat + 20 * $H), '여는 시간과 쉬는 날');
$check(MallRules::couponOff(['off' => 0, 'pct' => 10, 'max' => 1500, 'min' => 10000, 'until' => 9], 19990, 1) === 1500 && MallRules::couponOff(['off' => 0, 'pct' => 10, 'max' => 0, 'min' => 0, 'until' => 9], 19990, 1) === 1990 && MallRules::couponOff(['off' => 500, 'pct' => 0, 'max' => 0, 'min' => 0, 'until' => 9], 300, 1) === 300, '할인권 계산');
$check(MallRules::bizNoOk('123-45-67891') && !MallRules::bizNoOk('123-45-67890') && !MallRules::bizNoOk(''), '사업자번호 검증식');
$page = MallRules::page([['t' => 'head', 'text' => str_repeat('가', 90), 'onclick' => 'x'], ['t' => 'script', 'text' => 'x'], ['t' => 'video', 'url' => 'javascript:alert(1)'], ['t' => 'video', 'url' => 'https://a:b@x.kr/'], ['t' => 'photo', 'src' => '../config.php'], ['t' => 'go', 'to' => 'evil'], ['t' => 'go', 'to' => 'item', 'id' => '../x'], 'x', ['t' => ['a']]]);
$check(count($page) === 5 && mb_strlen($page[0]['text']) === 80 && !isset($page[0]['onclick']) && $page[1]['url'] === '' && $page[2]['url'] === '' && $page[3]['src'] === '' && $page[4]['id'] === '', '블록 허용 목록');
foreach ([array_fill(0, 61, ['t' => 'line']), array_fill(0, 60, ['t' => 'text', 'text' => str_repeat('가', 2000)])] as $big) { try { MallRules::page($big); $check(false, '상세 페이지 크기'); } catch (ApiError $e) { $check($e->codeName === 'PAGE_TOO_LONG', '상세 페이지 크기'); } }
MallRules::product(['options' => 'x', 'variants' => [1], 'unit' => 3, 'deal' => 'x', 'facts' => [[]], 'photos' => [['a']], 'keywords' => [[1]]]); $pass++; // 이상한 모양에도 멈추지 않음

// 2) DB
$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$origin = 'https://kkakkabatalk.com'; $auth = new GuestCookieAuth($db, str_repeat('m', 40), $origin, '/api', true);
$cfg = fn (int $on) => (function () use ($on) { $c = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor(); (new ReflectionProperty(Config::class, 'values'))->setValue($c, array_replace_recursive(Config::DEFAULTS, ['features' => ['goodsshop' => $on, 'shoptalk' => $on, 'shopmall' => $on, 'tableorder' => $on, 'partnercoupon' => $on, 'mallqueue' => $on, 'mallstaff' => $on, 'placestock' => $on, 'malljobs' => $on, 'bulkprice' => $on, 'shoplayout' => $on], 'rateLimitPerMinute' => 10000])); return $c; })();
$app = new App($db, $auth, new KgCouponClient($db, 3), false, $cfg(1));
$dir = sys_get_temp_dir() . '/kg-mall-' . getmypid(); $app->stores->uploadDir = "$dir/uploads"; $app->mall->adminsFile = "$dir/admins.json"; mkdir($dir);
$call = function (App $app, ?string $who, string $m, string $p, ?array $b = null, ?string $key = null) use ($origin, &$n) {
    return $app->handle(new Request($m, $p, ['origin' => $origin, 'idempotency-key' => $key ?? 'mall-' . getmypid() . '-' . (++$n)] + ($who ? ['cookie' => $who] : []), $b === null ? '' : json_encode($b)));
};
$r = fn (?string $who, string $m, string $p, ?array $b = null, ?string $key = null) => $call($app, $who, $m, $p, $b, $key);
if (($argv[1]??'')==='--worker') {
    if (getenv('KG_MALL_LOAD_TEST') !== '1' || !preg_match('/^kg_test_[a-z0-9_]+$/D',$db->one('SELECT DATABASE() db')['db'])) exit(2);
    echo "ready\n";
    fflush(STDOUT);
    [$cookie,$body,$key]=json_decode(stream_get_contents(STDIN),true,flags:JSON_THROW_ON_ERROR);
    [$status,$res]=$r($cookie,'POST','/v1/mall/orders',$body,$key);
    echo json_encode([$status,$res['id']??$res['code']]);
    rmdir($dir);
    exit;
}
$user = function (string $name, bool $talk = true) use ($db, $auth, $origin): array {
    [$id, $c] = $auth->issue(new Request('POST', '/v1/auth/guest', ['origin' => $origin], '')); preg_match('/kg_sid=[^;]+/', $c, $m); $mx = "@$name" . bin2hex(random_bytes(3)) . ':talk.test';
    if ($talk) $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', [$mx, $id]);
    return [$id, $m[0], $mx];
};
[$sellerId, $seller, $sellerMx] = $user('seller'); [$buyerId, $buyer, $buyerMx] = $user('buyer'); [, $other] = $user('other'); [, $guest] = $user('guest', false); [, $boss, $bossMx] = $user('boss');
file_put_contents("$dir/admins.json", json_encode(['owner' => $bossMx, 'admins' => []]));
$auth->talkGate = new Kkb\Services\TalkAccountGate(fn ($mx) => ['name'=>$mx, 'suspended'=>true]);
$check($r($buyer, 'GET', '/v1/mall')[0] === 403, '정지된 기존 세션');
$app->matrix->url = $origin;
$app->matrix->serverName = 'talk.test';
$app->matrix->fetch = fn () => [200, ['sub'=>'@held:talk.test']];
$blocked = $r(null, 'POST', '/v1/auth/matrix', ['accessToken'=>'test']);
$check($blocked[0] === 403 && !$db->one("SELECT 1 FROM kg_matrix_accounts WHERE matrix_user_id='@held:talk.test'"), '초대 전 계정 연결 금지');
$auth->talkGate = null;


$check($call(new App($db, $auth, new KgCouponClient($db, 3), false, $cfg(0)), $buyer, 'GET', '/v1/mall')[1]['code'] === 'FEATURE_OFF', '꺼져 있으면 403');
$check($r(null, 'GET', '/v1/mall')[0] === 401 && $r($guest, 'GET', '/v1/mall')[0] === 401, '톡 로그인 없이는 401');

$check($r($seller,'GET','/v1/mall/mine')[1]['can'] === ['personal','shipping'], '입점 전에도 기능 표시');
$adminPath = '/v1/mall/review/orders';
$check($r($seller,'GET',$adminPath)[0] === 403 && $r($buyer,'GET',$adminPath)[0] === 403, '전체 주문은 관리자 전용');
$adminPage = fn($query) => $app->handle(new Request('GET',$adminPath,['origin'=>$origin,'cookie'=>$boss],'',$query));
[$badStatus,$badPage] = $adminPage(['limit'=>101]);
$check($badStatus === 422 && $badPage['code'] === 'BAD_PAGE', '전체 주문 페이지 크기 제한');
$shop = ['name' => '시험 가게', 'intro' => '', 'logo' => '', 'cover' => '', 'address' => '시험 주소', 'phone' => '000', 'owner' => '시험', 'bizNo' => '123-45-67891', 'mailOrderNo' => '', 'open' => 0, 'close' => 1440, 'offDays' => [], 'notice' => '', 'status' => 'APPROVED', 'id' => 'mine',
    'coupons' => [['id' => 'x', 'title' => '천 원', 'off' => 1000, 'pct' => 0, 'max' => 0, 'min' => 5000, 'until' => (time() + 86400) * 1000]]];
$check($r($seller, 'POST', '/v1/mall/shop', ['bizNo' => '1'] + $shop)[0] === 422, '사업자번호가 틀리면 거절');
$S = $r($seller, 'POST', '/v1/mall/shop', $shop)[1]; $cid = $S['coupons'][0]['id'] ?? '';
$check($S['status'] === 'PENDING' && $S['id'] !== 'mine' && $cid !== 'x', '처음에는 확인 대기, 번호는 서버가 정함');

$im = imagecreatetruecolor(1200, 600); ob_start(); imagejpeg($im); $jpg = 'data:image/jpeg;base64,' . base64_encode(ob_get_clean());
$src = $r($seller, 'POST', '/v1/mall/photos', ['image' => $jpg])[1]['src'] ?? '';
$check(preg_match(MallRules::PHOTO, $src) === 1 && getimagesize("$dir/$src")[0] === 960, '사진을 다시 그려 저장');
$check($r($seller, 'POST', '/v1/mall/photos', ['image' => 'data:image/png;base64,' . base64_encode('<?php echo 1;')])[0] === 422, '사진이 아니면 거절');
$item = ['id' => '', 'name' => '시험 잼', 'category' => '식품', 'price' => 6000, 'sale' => 5000, 'photos' => [$src], 'options' => [['name' => '크기', 'values' => ['작음', '큼']]], 'variants' => [['key' => '작음', 'add' => 0, 'stock' => 3], ['key' => '큼', 'add' => 2000, 'stock' => 1]],
    'stock' => 0, 'keywords' => ['잼'], 'unit' => null, 'page' => [['t' => 'head', 'text' => '안녕']], 'facts' => [['원산지', '국산']], 'status' => 'open', 'prep' => 10, 'deal' => null, 'sold' => 0];
$check($r($other, 'POST', '/v1/mall/items', $item)[1]['code'] === 'NO_SHOP', '가게 없이는 상품을 못 올림');
foreach (['최저가 잼' => ['name' => '최저가 잼'], '금지 상품' => ['keywords' => ['소주']], '사진 없음' => ['photos' => []], '값' => ['price' => 55], '재고' => ['variants' => []]] as $why => $bad) $check($r($seller, 'POST', '/v1/mall/items', $bad + $item)[0] === 422, "거절: $why");
$item['categoryPath'] = ['식품','가공식품','잼'];
$check(isset($r($buyer,'GET','/v1/mall/categories')[1]['tree']['식품']['가공식품']), '분류 조회');
$check($r($seller,'POST','/v1/mall/items',['categoryPath'=>['식품','의류','상의']]+$item)[0] === 422, '다른 분류 거절');
$I = $r($seller, 'POST', '/v1/mall/items', $item)[1]; $id = $I['id'];
$pages="/v1/mall/items/$id/pages";
$blocks=[['t'=>'discount','text'=>'할인 안내'],['t'=>'line']];
$check($r($buyer,'GET',$pages)[0]===404,'다른 사람 임시 저장 조회 차단');
$check($r($seller,'POST',$pages,['draft'=>$blocks])[1]['draft']===$blocks,'임시 저장과 순서');
$check($r($seller,'GET',$pages)[1]['draft']===$blocks,'초안 재조회');
$check($r($seller,'POST','/v1/mall/items',['id'=>$id,'sold'=>0,'page'=>$blocks]+$item)[0]===200,'판 저장');
$versions=$r($seller,'GET',$pages)[1];
$check($versions['draft']===null && count($versions['versions'])===1,'게시와 이력');
$rev=['restore'=>(int)$versions['versions'][0]['id']];
$check($r($buyer,'POST',$pages,$rev)[0]===404,'남의 상품 복원 거절');
$check($r($seller,'POST',$pages,$rev)[1]['page']===\Kkb\Services\MallRules::page($item['page']??[]),'이전 판 복원');
$check($r($buyer,'POST','/v1/favorites',['kind'=>'item','ref'=>$id])[0]===404,'승인 전 상품 찜 거절');
$check($r($buyer, 'GET', '/v1/mall')[1]['products'] === [] || !in_array($id, array_column($r($buyer, 'GET', '/v1/mall')[1]['products'], 'id'), true), '승인 전 상품은 안 보임');
$check($r($buyer, 'GET', "/v1/mall/items/$id")[0] === 404 && $r($seller, 'GET', "/v1/mall/items/$id")[0] === 200, '승인 전 상세는 주인만');

$check($r($buyer, 'GET', '/v1/mall/review')[0] === 403, '관리자만 입점 목록');
$row = fn () => array_values(array_filter($r($boss, 'GET', '/v1/mall/review')[1]['shops'], fn ($x) => $x['id'] === $S['id']))[0];
$rev = $row()['rev'];
$check($r($seller, 'POST', "/v1/mall/review/{$S['id']}", ['ok' => true, 'rev' => $rev])[0] === 403, '스스로 승인 못 함');
$check($r($boss, 'POST', "/v1/mall/review/{$S['id']}", ['ok' => true, 'rev' => $rev + 1])[1]['code'] === 'SHOP_CHANGED' && $r($boss, 'POST', "/v1/mall/review/{$S['id']}", ['ok' => true, 'rev' => $rev])[0] === 200, '본 내용 그대로일 때만 승인');
$getMall = fn($path,$query=[]) => $app->handle(new Request('GET','/v1/mall'.$path,['origin'=>$origin,'cookie'=>$buyer],'',$query));
$show = ['banners'=>[['title'=>'봄','image'=>$src,'itemId'=>$id]],'events'=>[['title'=>'오늘','itemIds'=>[$id]]]];
$manage = '/v1/mall/review/showcase';
$check($r($seller,'POST',$manage,$show)[0]===403 && $r($buyer,'GET',$manage)[0]===403,'기획전 관리자 전용');
$check($r($boss,'POST',$manage,$show)[1]===$show && $getMall('/showcase')[1]===$show,'배너와 기획전 표시');
$check($r($boss,'POST',$manage,['events'=>[['title'=>'x','itemIds'=>['x']]]]+$show)[0]===422,'잘못된 상품 차단');
$check(in_array('시험 잼',$getMall('/suggest',['q'=>'시험 잼'])[1]['rows'],true) && !$getMall('/suggest',['q'=>'%'])[1]['rows'],'상품명 추천과 와일드카드');
$check(in_array($id,array_column($getMall('',['q'=>'잼','option'=>'작음','sort'=>'sold'])[1]['products'],'id')),'재고 옵션 검색');
$check(!in_array($id,array_column($getMall('',['minStars'=>'4.5'])[1]['products'],'id')) && $getMall('',['sort'=>'bad'])[0]===422,'별점과 정렬 검사');
$db->run("UPDATE kg_mall_items SET status='hidden' WHERE id=?",[$id]);
$check($getMall('/showcase')[1]===['banners'=>[],'events'=>[]],'숨긴 상품은 배너와 기획전 제외');
$db->run("UPDATE kg_mall_items SET status='open' WHERE id=?",[$id]);
$front = $r($buyer, 'GET', '/v1/mall')[1]; $mine = array_values(array_filter($front['products'], fn ($x) => $x['id'] === $id))[0] ?? null;
$check($mine && $mine['page'] === [] && !str_contains(json_encode($front), $sellerId), '승인 뒤 보이고 회원 번호는 없음');
$check($r($buyer,'POST','/v1/favorites',['kind'=>'item','ref'=>$id])[0]===200,'상품 찜');
$check(in_array($id,$r($buyer,'GET','/v1/favorites')[1]['items'],true),'찜 목록');
$r($buyer,'POST','/v1/favorites',['kind'=>'item','ref'=>$id,'on'=>false]);
$check($r($seller, 'POST', '/v1/mall/shop', ['notice' => '안내'] + $shop + $S)[1]['status'] === 'APPROVED', '안내 글만 바꾸면 그대로 열림');
// 매장 톡: '톡 문의 받기'를 켠 가게만 톡 아이디와 서명표를 주고, 표가 있어야만 하던 방의 상대가 맞는지 알려 준다
$app->mall->secret = bin2hex(random_bytes(24));
$tk = "/v1/mall/shops/{$S['id']}/talk";
$check($r($buyer, 'GET', $tk)[0] === 404, '톡 문의를 켜지 않은 가게는 아이디를 주지 않음');
$check($r($buyer, 'POST', "$tk/check", ['mx' => $sellerMx, 'buyer' => $buyerMx, 'ticket' => str_repeat('A', 43)])[0] === 404, '표 없이 아이디만 넣어 판매자를 맞혀 볼 수 없음');
$check($r($seller, 'POST', '/v1/mall/shop', ['talkAsk' => true] + $shop + $S)[1]['status'] === 'APPROVED', '톡 문의 켜기는 다시 확인 대기 아님');
[$st, $tt] = $r($buyer, 'GET', $tk); $check($st === 200 && $tt['mx'] === $sellerMx && $tt['name'] === $shop['name'] && strlen($tt['ticket']) === 43, '켠 가게는 판매자 톡 아이디와 서명표');
$check($r($guest, 'GET', $tk)[0] === 401 && $r($seller, 'GET', $tk)[0] === 404, '톡 계정이 없거나 내 가게면 못 받음');
$ck = fn ($who, $mx, $by, $t) => $r($who, 'POST', "$tk/check", ['mx' => $mx, 'buyer' => $by, 'ticket' => $t]);
$idem = fn () => (int) $db->one('SELECT COUNT(*) n FROM kg_idempotency WHERE user_id = ?', [$buyerId])['n']; $before = $idem();
$ok = $ck($buyer, $sellerMx, $buyerMx, $tt['ticket']); $own = $ck($seller, $sellerMx, $buyerMx, $tt['ticket']);
$check($ok[0] === 200 && $ok[1]['match'] === true && $ok[1]['on'] === true && $own[0] === 200, '손님과 판매자 모두 같은 표로 확인');
$check($ck($other, $sellerMx, $buyerMx, $tt['ticket'])[0] === 404 && $ck($buyer, $sellerMx, $bossMx, $tt['ticket'])[0] === 404 && $ck($buyer, $bossMx, $buyerMx, $tt['ticket'])[0] === 404, '방 밖 사람·바꾼 아이디는 404');
$check($idem() === $before, '확인 기록이 멱등 기록에 남지 않음');
$lim = fn ($k) => (int) ($db->one('SELECT hits FROM kg_rate_limits WHERE user_id = ? AND window_start = UTC_DATE()', [$k . substr(hash('sha256', $buyerId), 0, 33)])['hits'] ?? 0);
$check($lim('mt:') === 2 && $lim('mc:') === 1, '새 문의와 확인은 한도를 따로 센다');
$db->run("INSERT INTO kg_sanctions (user_id, kind, reason) VALUES (?, 'suspend', '시험')", [$sellerId]);
$ban = $ck($buyer, $sellerMx, $buyerMx, $tt['ticket']);
$check($r($buyer, 'GET', $tk)[0] === 404 && $ban[1]['match'] === true && $ban[1]['on'] === false, '정지된 판매자: 새 문의 막고 하던 방은 문의 끔으로');
$db->run('UPDATE kg_sanctions SET lifted_at = UTC_TIMESTAMP(3) WHERE user_id = ?', [$sellerId]);
$r($seller, 'POST', '/v1/mall/shop', ['talkAsk' => false] + $shop + $S);
$off = $ck($buyer, $sellerMx, $buyerMx, $tt['ticket'])[1];
$check($r($buyer, 'GET', $tk)[0] === 404 && $off['match'] === true && $off['on'] === false, '끈 뒤: 새 문의는 막고, 하던 방의 상대 확인은 됨');
$cid = $r($seller, 'GET', '/v1/mall/mine')[1]['shop']['coupons'][0]['id'];

// 주문
$soon = fn () => Db::iso((int) (ceil((microtime(true) * 1000 + 2_400_000) / 600_000) * 600_000));
$order = fn (array $x = []) => $x + ['shopId' => $S['id'], 'lines' => [['id' => $id, 'key' => '작음', 'qty' => 2]], 'couponId' => '', 'expectTotal' => 10000, 'pickupAt' => $soon(), 'memo' => '메모'];
$stock = fn () => array_column(json_decode($db->one('SELECT data FROM kg_mall_items WHERE id = ?', [$id])['data'], true)['variants'], 'stock', 'key');
// 배송 주문은 실제 가게 정책을 사용하고, 반품 승인 뒤 재고를 한 번만 복구한다.
$policy = ['base'=>3000,'freeFrom'=>10000,'jeju'=>4000,'island'=>6000,'islandZips'=>['99999']];
$check(MallShipping::quote($policy,['zip'=>'01234'],9999)['total'] === 3000,'기준액 미만 고정 배송비');
$check(MallShipping::quote($policy,['zip'=>'99999'],10000)['total'] === 6000,'무료 기준을 넘어도 도서 추가 요금');
$check(MallShipping::quote(MallShipping::policy(['base'=>0]),['zip'=>'01234'],1)['total'] === 0,'무료 배송');
(function () use ($db,$S,$check) {
    $db->run('DELETE FROM kg_coupon_names WHERE shop_id=?',[$S['id']]);
    require __DIR__.'/../bin/backfill-coupon-names.php';
    require __DIR__.'/../bin/backfill-coupon-names.php';
    $check((bool)$db->one("SELECT 1 FROM kg_coupon_names WHERE shop_id=? AND title<>''",[$S['id']]),'기존 할인권 복구와 재실행');
})();
$cart = $order(['shipping'=>['zip'=>'63001'],'expectTotal'=>14000]);
unset($cart['pickupAt']);
$route = '/v1/mall/orders';
$check($r($buyer,'POST',$route,$cart)[1]['code'] === 'NO_SHIPPING', '배송 미지원 가게');
$check($r($seller,'POST','/v1/mall/shop',['shipping'=>$policy]+$shop+$S)[0] === 200,'배송 정책 설정');
$check($r($buyer,'POST',$route,['expectTotal'=>10000]+$cart)[1]['code'] === 'PRICE_CHANGED' && $stock()['작음'] === 3,'제주 추가 요금과 재고 롤백');
$offers = [$shop['coupons'][0]];
foreach (['first','shipping','tier'] as $kind) {
    $offers[] = ['kind'=>$kind,'off'=>$kind==='shipping'?0:1000,'spendFrom'=>10000] + $shop['coupons'][0];
}
$issued = $r($seller,'POST','/v1/mall/shop',['shipping'=>$policy,'coupons'=>$offers]+$shop+$S)[1]['coupons'];
[, $first,$free,$tier] = array_column($issued,'id');
foreach ([$first,$free,$tier] as $offer) $check($r($buyer,'POST',"/v1/mall/coupons/$offer/claim",[])[0]===200,'종류별 발급');
$benefits = fn() => $getMall('/benefits',['shopId'=>$S['id']])[1];
$check($benefits()===['first'=>true,'spent'=>0],'첫 구매 자격');
$tryCoupon = fn($coupon,$amount) => $r($buyer,'POST',$route,['couponId'=>$coupon,'expectTotal'=>$amount]+$cart);
$check($tryCoupon([$first,$free],9000)[0]===409 && $tryCoupon($tier,16000)[0]===409,'중복과 누적액 미달 차단');
$check($r($buyer,'POST',$route,$order(['couponId'=>$free]))[0]===409,'픽업 배송 할인 거절');
$intro = $tryCoupon($first,16000)[1];
$check($intro['off']===1000 && !$benefits()['first'],'첫 구매 할인과 무료 기준 재계산');
$review='/v1/mall/review/';
$stats=array_column($r($boss,'GET',$review.'coupons')[1]['rows'],null,'couponId');
$check(($stats[$first]['discount']??null)===1000 && $stats[$first]['issued']===1 && $stats[$first]['used']===1 && !isset($stats[$first]['user_id']),'할인권 집계');
$half = ['itemId'=>$id,'key'=>'작음','qty'=>1];
$preview=fn($q)=>$app->handle(new Request('GET',"$route/{$intro['id']}/partial",['origin'=>$origin,'cookie'=>$seller],'',$q));
$check($preview(['qty'=>'1']+$half)[1]===['total'=>11000] && $stock()['작음']===1,'미리 보기 무변경');
$check($preview(['qty'=>'2']+$half)[1]['code']==='PARTIAL_UNAVAILABLE','전체 취소 미리 보기 제한');
$halfFirst = $r($seller,'POST',"$route/{$intro['id']}/partial",['expectTotal'=>11000]+$half)[1];
$check($halfFirst['total']===11000 && $halfFirst['off']===1000 && $stock()['작음']===2,'첫 구매 할인 부분 취소');
$r($buyer,'POST',"$route/{$intro['id']}/cancel",[]);
$zero = $tryCoupon($free,10000)[1];
$check($zero['off']===4000 && $zero['total']===10000 && $tryCoupon($first,16000)[0]===409,'지역 배송비 전액 할인과 첫 구매 재검사');
$halfFree = $r($seller,'POST',"$route/{$zero['id']}/partial",['expectTotal'=>5000]+$half)[1];
$check($halfFree['total']===5000 && $halfFree['off']===7000 && $halfFree['shipping']['total']===7000,'남은 주문 무료 배송 재계산');
$r($buyer,'POST',"$route/{$zero['id']}/cancel",[]);
$check($benefits()['first'],'취소 시 구매 자격 복구');
$buyerOrders = fn() => array_column($r($buyer,'GET','/v1/orders')[1]['rows'],null,'id');
$sellerOrders = fn() => array_column($r($seller,'GET','/v1/mall/mine')[1]['orders'],null,'id');
$check($r($seller,'GET','/v1/mall/mine')[1]['can'] === ['personal','shipping'], '입점 후 기능 표시');
$check(!str_contains(json_encode($front),$sellerMx), '공개 목록에서 판매자 톡 숨김');
$cancelId = $r($buyer,'POST',$route,$cart)[1]['id'];
$check($r($buyer,'POST',"$route/$cancelId/cancel",[])[0] === 200
    && !array_key_exists('talk',$sellerOrders()[$cancelId]) && !array_key_exists('talk',$buyerOrders()[$cancelId]), '취소한 배송 주문 양쪽 톡 숨김');
$sellerGet = fn($p,$q=[])=>$app->handle(new Request('GET','/v1/mall/'.$p,['origin'=>$origin,'cookie'=>$seller],'',$q));
$bulk = fn($type,$rows,$k=null)=>$r($seller,'POST',"/v1/mall/bulk/$type",['rows'=>$rows],$k);
$rows = array_fill(0,200,[]);
$check($bulk('items',[...$rows,[]])[0]===422 && $bulk('items',[])[0]===422,'일괄 입력 수 제한');
$rows[199] = ['status'=>'hidden','name'=>'묶음 시험']+$item;
$batchKey = 'batch-'.bin2hex(random_bytes(10));
$batch = $bulk('items',$rows,$batchKey);
$check($batch[0]===200 && count($batch[1]['rows'])===200 && !$batch[1]['rows'][0]['ok'] && $batch[1]['rows'][199]['ok']
    && $batch===$bulk('items',$rows,$batchKey),'200줄 선택 반영과 재시도');
$cutId = $r($buyer,'POST',$route,$cart)[1]['id'];
$alerts = $sellerGet('alerts',['threshold'=>'1'])[1];
$check(in_array($cutId,$alerts['orders'],true) && in_array(['itemId'=>$id,'key'=>'작음','stock'=>1],$alerts['stock'],true)
    && $sellerGet('alerts',['threshold'=>'101'])[0]===422,'새 주문과 옵션 재고 알림');
$part = ['itemId'=>$id,'key'=>'작음','qty'=>1,'expectTotal'=>12000];
$cut = fn($cookie,$body,$k=null)=>$r($cookie,'POST',"$route/$cutId/partial",$body,$k);
$check($cut($buyer,$part)[0]===404 && $cut($seller,['expectTotal'=>9000]+$part)[0]===409 && $stock()['작음']===1,'부분 취소 권한과 금액');
$cutKey = 'cut-'.bin2hex(random_bytes(10));
$changed = $cut($seller,$part,$cutKey);
$check($changed[0]===200 && $changed[1]['total']===12000 && $changed[1]['shipping']['base']===3000
    && $cut($seller,$part,$cutKey)===$changed && $stock()['작음']===2,'부분 취소 재고와 배송비 재계산');
$check($cut($seller,$part)[0]===409 && $r($buyer,'POST',"$route/$cutId/cancel",[])[0]===200 && $stock()['작음']===3,'나머지만 전체 취소');
require __DIR__.'/MallSafety.php';
if (getenv('KG_MALL_LOAD_TEST') === '1') require __DIR__.'/MallLoad.php';
$alertsSent=[];
$app->admin->talk=new Kkb\Services\TalkRelay('https://example.invalid/',str_repeat('k',32));
$app->admin->talk->fetch=function ($url,$headers,$payload) use (&$alertsSent,$db,$sellerMx,$check) {
    $data=json_decode($payload,true);
    $check(!$db->pdo->inTransaction() && $data===['action'=>'order-alert','userId'=>$sellerMx,'kind'=>$data['kind']], 'commit 뒤 가게에 종류만 전송');
    $alertsSent[]=$data['kind'];
    throw new RuntimeException('mock offline');
};
$alertKey='alert-'.bin2hex(random_bytes(8));
$once=$r($buyer,'POST',$route,$cart,$alertKey);
$check($once[0]===200 && $once===$r($buyer,'POST',$route,$cart,$alertKey) && $alertsSent===['new'],'알림 실패와 주문 재시도 분리');
$r($buyer,'POST',"$route/{$once[1]['id']}/cancel",[],$alertKey.'x');
$r($buyer,'POST',"$route/{$once[1]['id']}/cancel",[],$alertKey.'x');
$check($alertsSent===['new','cancel'],'취소 한 번');
$alertsSent=[];
$shipment = $r($buyer,'POST',$route,$cart)[1];
$check($shipment['total'] === 14000 && $shipment['pickupCode'] === null && $shipment['shipping']['base'] === 0,'기준액 무료와 제주 추가');
$sid = $shipment['id'];
$check($buyerOrders()[$sid]['talk'] === $sellerMx && $sellerOrders()[$sid]['talk'] === $buyerMx, '배송 주문 양쪽 상대 톡');
$query = ['source'=>'mall','channel'=>'parcel','limit'=>'1','offset'=>'0'];
[$status,$page1] = $adminPage($query);
$check($status === 200 && $page1['next'] === 1 && $page1['rows'][0]['channel'] === 'parcel'
    && !array_key_exists('talk',$page1['rows'][0]) && $page1 === Kkb\Services\AdminOrderList::page($db,$query), '관리자 전체 주문 응답과 조건 일치');
$check($adminPage(['offset'=>'1']+$query)[1]['rows'][0]['id'] !== $page1['rows'][0]['id'], '전체 주문 다음 쪽');
$change = fn($who,$act,$data=[]) => $r($who,'POST',"$route/{$shipment['id']}/$act",$data);
$check($change($other,'accept')[0] === 404 && $change($seller,'accept')[0] === 200,'판매자만 접수');
$check($change($seller,'ready')[0] === 409 && $change($seller,'ship')[0] === 422,'매장 수령 및 빈 송장 금지');
$bill = ['carrier'=>'cj','no'=>'001234567890'];
$labels = $bulk('shipments',[['id'=>$sid]+$bill,['id'=>$sid]+$bill])[1]['rows'];
$check($labels[0]['ok'] && !$labels[1]['ok'],'중복 발송 방지');
$check($buyerOrders()[$sid]['shipping']['parcel'] === $bill && $change($buyer,'cancel')[0] === 409,'발송 후 취소 차단');
$due = fn () => $buyerOrders()[$sid]['shipping']['autoAt'] ?? 0;
$check(abs($due() - (time() + 14 * 86400) * 1000) < 60_000 && Kkb\Services\Mall::autoReceive($db) === 0 && $buyerOrders()[$sid]['status'] === 'shipped','보내면 14일 뒤 기한을 적고 그 전에는 바꾸지 않음');
$setDue = fn (string $sql) => $db->run("UPDATE kg_mall_orders SET shipping_json = $sql WHERE id = ?", [$sid]);
$setDue("JSON_SET(shipping_json, '$.autoAt', 1000)");
$check($change($seller,'wait')[0] !== 200 && $change($buyer,'wait')[0] === 200 && $due() > time() * 1000 && Kkb\Services\Mall::autoReceive($db) === 0 && $buyerOrders()[$sid]['shipping']['parcel'] === $bill,'아직 못 받았어요: 손님만 기한을 미룸');
$setDue("JSON_REMOVE(shipping_json, '$.autoAt')");
$check(Kkb\Services\Mall::autoReceive($db) === 0 && $change($buyer,'wait')[0] === 409 && $buyerOrders()[$sid]['status'] === 'shipped','기한이 없는 옛 주문은 자동으로 바꾸지 않음');
$setDue("JSON_SET(shipping_json, '$.autoAt', 1000)");
$check(Kkb\Services\Mall::autoReceive($db) === 1 && Kkb\Services\Mall::autoReceive($db) === 0 && ($auto = $buyerOrders()[$sid])['status'] === 'delivered' && !isset($auto['shipping']['autoAt']) && abs($auto['shipping']['receivedAt'] - time() * 1000) < 60_000 && end($auto['log'])['by'] === 'system','기한이 지나면 한 번만 받은 것으로, 반품 7일은 그때부터');
$db->run("UPDATE kg_mall_orders SET status = 'shipped' WHERE id = ?", [$sid]);
$check($change($buyer,'receive')[0] === 200 && $change($buyer,'exchange',['reason'=>'사이즈'])[0] === 200,'교환 접수');
$check($change($seller,'reship',$bill)[0] === 409 && $change($seller,'reship',['no'=>'009876543210']+$bill)[0] === 200,'교환 새 송장');
$check($change($buyer,'receive')[0] === 200 && $change($buyer,'return',['reason'=>'파손'])[0] === 200,'반품 접수');
$check($alertsSent===['new','return'],'반품 한 번');
$app->admin->talk->fetch=fn()=>[200,['devices'=>0]];
$processing=['source'=>'mall','id'=>$sid,'reason'=>'접수 확인'];
$check($r($boss,'POST',$review.'returns',$processing)[1]['status']==='processing' && $r($boss,'POST',$review.'returns',$processing)[0]===409 && $buyerOrders()[$sid]['status']==='returning','반품 처리 기록만 남김');
$check($change($seller,'deny',['reason'=>'확인 요청'])[1]['status'] === 'delivered' && $stock()['작음'] === 1,'반품 거절 재고 유지');
$check($benefits()['spent']===14000,'배송 완료 주문 누적액');
$today = gmdate('Y-m-d',time()+32400);
$check($sellerGet('sales',['from'=>$today,'to'=>$today])[1]['rows']===[['date'=>$today,'count'=>1,'total'=>14000]],'한국 날짜 매출');
$check($sellerGet('sales',['from'=>'2026-01-01','to'=>'2026-04-03'])[0]===422 && $sellerGet('sales',['from'=>'2026-02-30','to'=>$today])[0]===422,'매출 기간 제한');
file_put_contents("$dir/desk.json",json_encode(['fee'=>['market'=>2.5]]));
$summaryRows=$app->handle(new Request('GET',$review.'settlement',['origin'=>$origin,'cookie'=>$boss],'',['month'=>gmdate('Ym',time()+32400)]))[1]['rows'];
$check(!in_array('',array_column($summaryRows,'shopName'),true) && count(array_column($summaryRows,'shopName'))===count($summaryRows),'정산 가게 이름');
$check((array_column($summaryRows,'fee','shop')[$S['id']]??null)===350,'정책 수수료 셈');
unlink("$dir/desk.json");
$check(isset($r($boss,'GET',$review.'reward-blocks')[1]['rows']),'톡 관리자 차단 기록');
$shopRef=$db->one('SELECT id FROM kg_talk_shops LIMIT 1')['id']??null;
if ($shopRef) foreach ([true,false] as $hide) {
    $check($r($boss,'POST',$review.'gift-visibility',['shop'=>$shopRef,'goods'=>'trial','hidden'=>$hide])[1]['hidden']===$hide,'선물 숨김과 복원');
}
$graded = $r($buyer,'POST',$route,$order(['couponId'=>$tier,'lines'=>[['id'=>$id,'key'=>'큼','qty'=>1]],'expectTotal'=>6000]))[1];
$check(($graded['off']??0)===1000,'등급 할인');
$r($buyer,'POST',"$route/{$graded['id']}/cancel",[]);
$check($change($buyer,'return',['reason'=>'재검토','want'=>'repair'])[0] === 422 && $change($buyer,'return',['reason'=>'재검토','kind'=>'hack'])[0] === 422 && $change($buyer,'return',['reason'=>'재검토','photos'=>['https://evil/x']])[0] === 422,'하자 접수 칸 확인');
$check($change($buyer,'return',['reason'=>'재검토','kind'=>'broken','want'=>'partial','detail'=>'모서리가 깨졌어요','photos'=>['mxc://talk.test/abc']])[0] === 200,'반품 재신청');
$claim = $buyerOrders()[$sid]['shipping']['claim'] ?? [];
$check(($claim['kind'] ?? '') === 'broken' && $claim['want'] === 'partial' && $claim['photos'] === ['mxc://talk.test/abc'] && is_int($claim['at']) && !isset($claim['answeredAt']),'하자 내용 저장');
$check($change($seller,'approve')[1]['status'] === 'returned' && $change($seller,'approve')[0] === 409 && $stock()['작음'] === 3,'재고 중복 복구 방지');
$check(is_int($buyerOrders()[$sid]['shipping']['claim']['answeredAt'] ?? null),'가게 답한 시각');
$cid = $r($seller, 'GET', '/v1/mall/mine')[1]['shop']['coupons'][0]['id'];
[, $individual] = $user('individual');
$personal = $r($individual,'POST','/v1/mall/shop',['sellerType'=>'personal']+$shop)[1];
$check($personal['seller']==='personal' && $personal['sellerType'] === 'personal' && $personal['bizNo'] === '', '개인 판매자 가입');
$individualRow = array_values(array_filter($r($boss,'GET','/v1/mall/review')[1]['shops'],fn($v)=>$v['id']===$personal['id']))[0];
$check($r($boss,'POST',"/v1/mall/review/{$personal['id']}",['ok'=>true,'rev'=>$individualRow['rev']])[0] === 200,'개인 판매자 승인');
$publicSeller = array_values(array_filter($r($buyer,'GET','/v1/mall')[1]['shops'],fn($v)=>$v['id']===$personal['id']))[0];
$check($publicSeller['address'] === '' && $publicSeller['phone'] === '' && $publicSeller['owner'] === '', '개인 판매자 정보 보호');
$check($publicSeller['seller']==='personal' && $S['seller']==='business','공개 판매자 유형');
$services=$r($buyer,'GET','/v1/mall/categories')[1]['tree']['재능과 생활 서비스'];
foreach ($services as $middle=>$list) foreach ($list as $leaf) {
    $path=['재능과 생활 서비스',$middle,$leaf];
    $check(MallRules::product(['category'=>$path[0],'categoryPath'=>$path]+$item)['categoryPath']===$path,'생활 서비스 분류');
}
$check($r($individual,'POST','/v1/mall/shop',$shop)[1]['status'] === 'PENDING','사업자 전환 심사');
$check($r($buyer, 'POST', '/v1/mall/orders', $order(['expectTotal' => 100]))[1]['code'] === 'PRICE_CHANGED' && $stock()['작음'] === 3, '값이 다르면 거절하고 재고는 그대로');
$check($r($buyer, 'POST', '/v1/mall/orders', $order(['couponId' => $cid, 'expectTotal' => 9000]))[1]['code'] === 'COUPON_CHANGED', '받지 않은 할인권은 못 씀');
$check($r($buyer, 'POST', "/v1/mall/coupons/$cid/claim", [])[0] === 200 && in_array($cid, $r($buyer, 'GET', '/v1/mall')[1]['coupons'], true), '할인권 받기');
$check($r($buyer, 'POST', '/v1/mall/orders', $order(['lines' => [['id' => $id, 'key' => '큼', 'qty' => 2]], 'expectTotal' => 14000]))[1]['code'] === 'SOLD_OUT', '재고보다 많으면 거절');
$check($r($buyer, 'POST', '/v1/mall/orders', $order(['pickupAt' => Db::iso((int) (microtime(true) * 1000) + 60000)]))[1]['code'] === 'BAD_PICKUP_TIME', '너무 이른 시각 거절');
foreach ([['id' => $id, 'key' => '작음', 'qty' => -1], ['id' => $id, 'key' => '작음', 'qty' => 1.5], ['id' => [], 'key' => '', 'qty' => 1]] as $l) $check($r($buyer, 'POST', '/v1/mall/orders', $order(['lines' => [$l]]))[0] === 422, '이상한 수량 거절');
$o1 = $r($buyer, 'POST', '/v1/mall/orders', $order(['couponId' => $cid, 'expectTotal' => 9000]), 'mall-same-key-' . getmypid()); $again = $r($buyer, 'POST', '/v1/mall/orders', json_decode(json_encode($order(['couponId' => $cid, 'expectTotal' => 9000])), true), 'mall-same-key-' . getmypid());
$check($o1[0] === 200 && $o1[1]['total'] === 9000 && $stock()['작음'] === 1 && ($again[1]['id'] ?? '') === $o1[1]['id'], '주문하면 재고가 줄고, 같은 요청은 한 번만');
$oid = $o1[1]['id'];
$check($r($buyer, 'POST', "/v1/mall/coupons/$cid/claim", [])[1]['code'] === 'COUPON_USED', '쓴 할인권은 다시 못 받음');
$check($r($seller, 'POST', '/v1/mall/items', ['id' => $id, 'status' => 'hidden'] + $item)[1]['code'] === 'STOCK_CHANGED', '옛 재고로 덮어쓰지 못함');
$check($r($other, 'POST', "/v1/mall/orders/$oid/cancel", [])[0] === 404 && $r($buyer, 'POST', "/v1/mall/orders/$oid/accept", [])[0] === 404, '남의 주문, 손님의 접수는 못 함');
$check(!array_key_exists('talk',$buyerOrders()[$oid]) && !array_key_exists('talk',$sellerOrders()[$oid]), '방문 수령 양쪽 톡 숨김');
$check(in_array($oid, array_column($r($buyer, 'GET', '/v1/orders')[1]['rows'], 'id'), true) && $r($buyer, 'POST', "/v1/orders/$oid/cancel", [])[1]['status'] === 'canceled', '내 주문에 함께 보이고 거기서 취소');
$check($stock()['작음'] === 3 && in_array($cid, $r($buyer, 'GET', '/v1/mall')[1]['coupons'], true) && $r($buyer, 'POST', "/v1/orders/$oid/cancel", [])[1]['code'] === 'BAD_STATUS', '취소하면 재고와 할인권이 돌아오고 두 번은 안 됨');
// 테이블 QR 주문: 가게가 테이블 수를 정해야 하고, 결제는 매장에서, 픽업 시각·번호표 없음
$tk = ''; $tab = fn (array $x = []) => array_diff_key($order($x + ['lines' => [['id' => $id, 'key' => '작음', 'qty' => 1]], 'expectTotal' => 5000, 'table' => '3', 'tableKey' => $tk]), isset($x['pickupAt']) ? [] : ['pickupAt' => 1]);
$check($r($buyer, 'POST', '/v1/mall/orders', $tab())[1]['code'] === 'TABLE_CLOSED', '테이블이 없는 가게는 거절');
$t10 = $r($seller, 'POST', '/v1/mall/shop', ['tables' => 10, 'open' => 0, 'close' => 1440] + $shop + $S); $check($t10[0] === 200 && ($t10[1]['tables'] ?? null) === 10, '테이블 10개 ' . json_encode([$t10[0], $t10[1]['tables'] ?? 'none', $t10[1]['code'] ?? '']));
$check($r($seller, 'POST', '/v1/mall/shop', array_diff_key(['open' => 0, 'close' => 1440] + $shop + $S, ['tables' => 1]))[1]['tables'] === 10, '테이블 수를 빼고 저장해도 그대로 ' . json_encode(array_intersect_key($r($seller, 'GET', '/v1/mall/mine')[1]['shop'], ['tables' => 1, 'status' => 1, 'open' => 1])));
$keys = $t10[1]['tableKeys'] ?? []; $check(count($keys) === 10 && !isset($t10[1]['tableSecret']), '테이블마다 열쇠, 비밀값은 안 보임');
$check($r($buyer, 'POST', '/v1/mall/orders', $tab(['tableKey' => $keys[0]]))[1]['code'] === 'TABLE_CLOSED', '다른 테이블 열쇠로는 주문 못 함(번호만 바꾸기 막음)');
$fr = $r($buyer, 'GET', '/v1/mall')[1]; $check(!str_contains(json_encode($fr), $keys[2]) && !str_contains(json_encode($fr), 'tableSecret'), '손님 화면에 열쇠 없음');
[$tc, $to] = $r($buyer, 'POST', '/v1/mall/orders', $tab(['tableKey' => $keys[2]]));
$check($tc === 200 && $to['table'] === 3 && $to['pickupCode'] === null && $stock()['작음'] === 2, '테이블 3번 주문, 번호표 없음 ' . $tc . json_encode($to));
$check($r($buyer, 'POST', '/v1/mall/orders', $tab(['table' => '11']))[1]['code'] === 'TABLE_CLOSED' && $r($buyer, 'POST', '/v1/mall/orders', $tab(['table' => 'x']))[1]['code'] === 'BAD_TABLE', '없는 테이블·틀린 번호 거절');
$check($r($buyer, 'POST', '/v1/mall/orders', $tab(['pickupAt' => $soon()]))[1]['code'] === 'BAD_TABLE', '테이블 주문에 픽업 시각을 함께 보내면 거절');
$check($r($buyer, 'POST', "/v1/orders/{$to['id']}/cancel", [])[0] === 200 && $stock()['작음'] === 3, '테이블 주문 취소하면 재고 복구');
$nk = $r($seller, 'POST', '/v1/mall/shop', ['newTableKeys' => true, 'tables' => 10, 'open' => 0, 'close' => 1440] + $shop + $S)[1]['tableKeys'] ?? []; $ok2 = $r($buyer, 'POST', '/v1/mall/orders', $tab(['tableKey' => $keys[2]])); $check(count($nk) === 10 && $nk[2] !== $keys[2] && ($ok2[1]['code'] ?? '') === 'TABLE_CLOSED', 'QR을 새로 만들면 예전 QR은 못 씀 ' . json_encode([count($nk), $ok2[0], $ok2[1]['code'] ?? '']));
$r($seller, 'POST', '/v1/mall/shop', ['tables' => 0] + $shop + $S);

// 제휴 할인권: 두 가게가 서로 제휴로 올려야 하고, 손님이 제휴 가게에서 받아 간 주문이 있어야 받고 쓴다
$O = $r($other, 'POST', '/v1/mall/shop', ['name' => '이웃 가게', 'partners' => [$S['id']]] + $shop)[1]; $db->run("UPDATE kg_mall_shops SET status = 'APPROVED' WHERE id = ?", [$O['id']]);
$check(($O['partners'] ?? null) === [$S['id']], '제휴 가게 목록 저장 ' . json_encode($O['partners'] ?? null));
$check($r($other, 'POST', '/v1/mall/shop', ['partners' => ['bad']] + $O + $shop)[1]['code'] === 'BAD_SHOP', '틀린 제휴 가게 번호 거절');
$pc = ['kind' => 'partner', 'partner' => $O['id'], 'title' => '이웃 손님 천 원', 'off' => 1000, 'pct' => 0, 'max' => 0, 'min' => 0, 'until' => (time() + 86400) * 1000];
$check($r($seller, 'POST', '/v1/mall/shop', ['coupons' => [['partner' => ''] + $pc]] + $shop + $S)[1]['code'] === 'BAD_COUPON', '제휴 가게 없는 제휴 할인권 거절');
$withP = $r($seller, 'POST', '/v1/mall/shop', ['coupons' => [...$S['coupons'], $pc]] + $shop + $S)[1]; $pid = end($withP['coupons'])['id'];
$check($r($buyer, 'POST', "/v1/mall/coupons/$pid/claim", [])[1]['code'] === 'NOT_PARTNER_BUYER', '제휴 가게 손님이 아니면 못 받음');
$db->run("INSERT INTO kg_mall_orders (id, user_id, shop_id, shop_name, lines_json, total, pickup_at, pickup_code, status, log_json, created_at) VALUES (?, ?, ?, '이웃 가게', '[]', 3000, NOW(3), 'P001', 'picked', '[]', NOW(3))", [bin2hex(random_bytes(16)), $buyerId, $O['id']]);
$check($r($buyer, 'POST', "/v1/mall/coupons/$pid/claim", [])[0] === 200, '제휴 가게에서 받아 간 손님은 받음');
$r($other, 'POST', '/v1/mall/shop', ['partners' => []] + $O + $shop);
$check($r($buyer, 'POST', '/v1/mall/orders', $order(['lines' => [['id' => $id, 'key' => '작음', 'qty' => 1]], 'expectTotal' => 4000, 'couponId' => $pid]))[1]['code'] === 'COUPON_CHANGED', '상대 가게가 제휴를 끊으면 쓸 수 없음');
$r($other, 'POST', '/v1/mall/shop', ['partners' => [$S['id']]] + $O + $shop);
[$pcS, $pcO] = $r($buyer, 'POST', '/v1/mall/orders', $order(['lines' => [['id' => $id, 'key' => '작음', 'qty' => 1]], 'expectTotal' => 4000, 'couponId' => $pid]));
$check($pcS === 200 && $pcO['off'] === 1000, '제휴 할인권으로 천 원 할인 ' . $pcS . json_encode($pcO['code'] ?? ''));
if ($pcS === 200) $r($buyer, 'POST', "/v1/orders/{$pcO['id']}/cancel", []);
$r($seller, 'POST', '/v1/mall/shop', ['coupons' => $S['coupons']] + $shop + $S);

// 줄서기(1:1): 가게가 켜야 받고, 손님은 내 번호·앞 팀 수만, 가게는 번호·인원·상태만 본다
$q = "/v1/mall/queue/{$S['id']}";
$check($r($buyer, 'POST', $q, ['party' => 2])[1]['code'] === 'QUEUE_CLOSED', '가게가 줄을 켜지 않으면 거절');
$r($seller, 'POST', '/v1/mall/shop', ['queue' => true, 'open' => 0, 'close' => 1440] + $shop + $S);
$check($r($buyer, 'POST', $q, ['party' => 0])[0] === 422, '인원 0명 거절');
[$qs, $qt] = $r($buyer, 'POST', $q, ['party' => 2]); $check($qs === 200 && $qt['ticket']['no'] === 1 && $qt['ticket']['ahead'] === 0, '줄 서기 1번 ' . $qs . json_encode($qt));
$check($r($buyer, 'POST', $q, ['party' => 2])[1]['code'] === 'IN_QUEUE', '한 가게에 한 줄');
$t2 = $r($other, 'POST', $q, ['party' => 4])[1]['ticket']; $check($t2['no'] === 2 && $t2['ahead'] === 1, '2번은 앞에 한 팀');
$ql = $r($seller, 'GET', '/v1/mall/queue')[1]; $check($ql['open'] === true && count($ql['rows']) === 2 && !isset($ql['rows'][0]['user']) && !isset($ql['rows'][0]['user_id']), '가게는 번호·인원만 ' . json_encode($ql));
$check($r($buyer, 'GET', '/v1/mall/queue')[0] === 404, '가게 없는 손님은 줄 목록 못 봄');
$check($r($other, 'POST', '/v1/mall/queue/item/' . $ql['rows'][0]['id'], ['action' => 'call'])[0] === 404, '남의 가게 줄은 못 부름');
$check($r($seller, 'POST', '/v1/mall/queue/item/' . $ql['rows'][0]['id'], ['action' => 'call'])[0] === 200 && $r($buyer, 'GET', $q)[1]['ticket']['status'] === 'called', '부르면 손님 화면에 들어오세요');
$check($r($other, 'GET', $q)[1]['ticket']['ahead'] === 0, '앞 팀이 불리면 앞에 0팀');
$r($seller, 'POST', '/v1/mall/queue/item/' . $ql['rows'][0]['id'], ['action' => 'seat']);
$check($r($buyer, 'GET', $q)[1]['ticket'] === null && $r($buyer, 'POST', $q, ['party' => 1])[1]['ticket']['no'] === 3, '앉은 뒤 다시 서면 새 번호');
$check($r($other, 'POST', "$q/leave", [])[0] === 200 && $r($other, 'GET', $q)[1]['ticket'] === null, '줄에서 나가기');
$r($buyer, 'POST', "$q/leave", []); $r($seller, 'POST', '/v1/mall/shop', ['queue' => false] + $shop + $S);
// 어제 끝나지 않은 줄은 오늘 막지 않고, 가게 목록에도 남지 않는다
$r($seller, 'POST', '/v1/mall/shop', ['queue' => true, 'open' => 0, 'close' => 1440] + $shop + $S);
$r($buyer, 'POST', $q, ['party' => 2]); $db->run('UPDATE kg_mall_queue SET day = DATE_SUB(day, INTERVAL 1 DAY) WHERE shop_id = ? AND status = ?', [$S['id'], 'waiting']);
[$ys, $yt] = $r($buyer, 'POST', $q, ['party' => 2]); $check($ys === 200 && $yt['ticket']['status'] === 'waiting', '어제 줄이 남아도 오늘 다시 설 수 있음 ' . $ys . json_encode($yt));
$check(count($r($seller, 'GET', '/v1/mall/queue')[1]['rows']) === 1, '가게 목록엔 오늘 줄만');
$r($buyer, 'POST', "$q/leave", []); $r($seller, 'POST', '/v1/mall/shop', ['queue' => false] + $shop + $S);

// 가게 직원: 접수·준비·건넴만, 한 일은 기록, 손님 톡 아이디는 안 보임
[, $staffC, $staffMx] = $user('staffer');
$check($r($seller, 'POST', '/v1/mall/shop', ['staff' => ['bad id']] + $shop + $S)[1]['code'] === 'BAD_SHOP', '틀린 직원 아이디 거절');
$check($r($seller, 'POST', '/v1/mall/shop', ['staff' => [$staffMx, $sellerMx]] + $shop + $S)[1]['staff'] === [$staffMx], '직원 정하기(주인 자신은 빠짐)');
[$sc, $so] = $r($buyer, 'POST', '/v1/mall/orders', $order(['lines' => [['id' => $id, 'key' => '작음', 'qty' => 1]], 'expectTotal' => 5000])); $sid = $so['id'] ?? '';
$check($sc === 200 && $r($other, 'POST', "/v1/mall/orders/$sid/accept", [])[0] === 404, '직원이 아니면 접수 못 함 ' . $sc);
$check($r($staffC, 'POST', "/v1/mall/orders/$sid/accept", [])[0] === 200, '직원이 접수');
$check($r($staffC, 'POST', "/v1/mall/orders/$sid/cancel", [])[0] === 404, '직원은 취소 못 함');
$sl = $r($staffC, 'GET', '/v1/mall/staff/orders')[1]; $mineO = array_values(array_filter($sl['shops'][0]['orders'] ?? [], fn ($x) => $x['id'] === $sid));
$check(count($mineO) === 1 && array_key_exists('memo', $mineO[0]) && !isset($mineO[0]['talk']) && !str_contains(json_encode($sl), $buyerMx), '직원 주문 목록에 손님 아이디 없음');
$lg = $r($seller, 'GET', '/v1/mall/staff/log')[1]['rows']; $check(($lg[0]['who'] ?? '') === $staffMx && $lg[0]['action'] === 'accept' && $lg[0]['order'] === $sid, '직원이 한 일 기록');
$check($r($staffC, 'GET', '/v1/mall/staff/log')[0] === 404, '직원은 기록을 못 봄');
$r($seller, 'POST', '/v1/mall/shop', ['staff' => []] + $shop + $S);
$check($r($staffC, 'POST', "/v1/mall/orders/$sid/ready", [])[0] === 404, '직원에서 빼면 바로 못 함');
$r($seller, 'POST', "/v1/mall/orders/$sid/cancel", []);

// 장소별 재고와 묶어 둔 수
$check($r($seller, 'POST', '/v1/mall/items', ['places' => [['name' => '매장', 'qty' => 1]]] + $item)[1]['code'] === 'BAD_PLACES', '옵션 있는 상품은 장소별 재고 거절');
$check($r($seller, 'POST', '/v1/mall/items', ['options' => [], 'variants' => [], 'places' => [['name' => '매장', 'qty' => 1], ['name' => '매장', 'qty' => 2]]] + $item)[1]['code'] === 'BAD_PLACES', '같은 장소 이름 거절');
[$pc, $P] = $r($seller, 'POST', '/v1/mall/items', ['options' => [], 'variants' => [], 'stock' => 50, 'hold' => 1, 'places' => [['name' => '매장', 'qty' => 1], ['name' => '창고', 'qty' => 2]]] + $item);
$check($pc === 200 && $P['stock'] === 3 && $P['hold'] === 1, '재고는 장소 합 ' . $pc . json_encode($P['code'] ?? ''));
$unit = ($P['sale'] ?? 0) ?: ($P['price'] ?? 0);
[$oc, $O1] = $r($buyer, 'POST', '/v1/mall/orders', $order(['lines' => [['id' => $P['id'] ?? '', 'key' => '', 'qty' => 2]], 'expectTotal' => 2 * $unit]));
$it = fn () => json_decode((string) $db->one('SELECT data FROM kg_mall_items WHERE id = ?', [$P['id'] ?? ''])['data'], true);
$check($oc === 200 && array_column($it()['places'], 'qty') === [0, 1], '앞 장소부터 뺌 ' . $oc . json_encode($O1['code'] ?? ''));
$check($r($buyer, 'POST', '/v1/mall/orders', $order(['lines' => [['id' => $P['id'] ?? '', 'key' => '', 'qty' => 1]], 'expectTotal' => $unit]))[1]['code'] === 'SOLD_OUT', '묶어 둔 1개는 팔지 않음');
$r($buyer, 'POST', "/v1/mall/orders/{$O1['id']}/cancel", []);
$check(array_column($it()['places'], 'qty') === [2, 1] && $it()['stock'] === 3, '취소하면 첫 장소로 돌아옴');
// 받을 매장을 고르면 그 매장 재고에서 빼고, 취소하면 그 매장으로
$check($r($buyer, 'POST', '/v1/mall/orders', $order(['place' => '창고', 'shipping' => ['zip' => '06236'], 'lines' => [['id' => $P['id'], 'key' => '', 'qty' => 1]], 'expectTotal' => $unit]))[1]['code'] === 'BAD_PLACE', '택배 주문은 매장 고르기 거절');
$check($r($buyer, 'POST', '/v1/mall/orders', $order(['place' => '없는 곳', 'lines' => [['id' => $P['id'], 'key' => '', 'qty' => 1]], 'expectTotal' => $unit]))[1]['code'] === 'SOLD_OUT', '없는 매장은 품절로');
[$wc, $W] = $r($buyer, 'POST', '/v1/mall/orders', $order(['place' => '창고', 'lines' => [['id' => $P['id'], 'key' => '', 'qty' => 1]], 'expectTotal' => $unit]));
$check($wc === 200 && array_column($it()['places'], 'qty') === [2, 0] && ($W['place'] ?? '') === '창고', '창고에서 뺌 ' . $wc . json_encode($W['code'] ?? ''));
$check($r($buyer, 'POST', '/v1/mall/orders', $order(['place' => '창고', 'lines' => [['id' => $P['id'], 'key' => '', 'qty' => 1]], 'expectTotal' => $unit]))[1]['code'] === 'SOLD_OUT', '창고가 비면 품절');
$r($buyer, 'POST', "/v1/mall/orders/{$W['id']}/cancel", []);
$check(array_column($it()['places'], 'qty') === [2, 1] && $it()['stock'] === 3, '취소하면 창고로 돌아옴');
$r($seller, 'POST', "/v1/mall/items/{$P['id']}/remove", []);
// 일 줄: 큰 표를 50줄씩, 틀린 줄만 빠지고 진행·실패한 줄을 본다
$jrows = []; for ($k = 0; $k < 120; $k++) $jrows[] = $k === 7 || $k === 99 ? ['name' => ''] : ['name' => "일줄 상품 $k", 'price' => 1000, 'stock' => 1, 'category' => '생활'];
$check($r($seller, 'POST', '/v1/mall/jobs', ['type' => 'items', 'rows' => array_fill(0, 2001, ['name' => 'x'])])[1]['code'] === 'BAD_ROWS', '2,000줄 넘으면 거절');
[$jc, $J] = $r($seller, 'POST', '/v1/mall/jobs', ['type' => 'items', 'rows' => $jrows]); $check($jc === 200 && $J['state'] === 'running' && $J['total'] === 120, '일 만들기 ' . $jc);
$check($r($seller, 'POST', '/v1/mall/jobs', ['type' => 'items', 'rows' => $jrows])[1]['code'] === 'JOB_RUNNING', '하던 일이 있으면 거절');
$check($r($other, 'POST', "/v1/mall/jobs/{$J['id']}/step", [])[0] === 404, '남의 가게 일은 못 함');
$J = $r($seller, 'POST', "/v1/mall/jobs/{$J['id']}/step", [])[1]; $check($J['done'] === 50 && $J['state'] === 'running', '50줄씩');
$J = $r($seller, 'POST', "/v1/mall/jobs/{$J['id']}/step", [])[1]; $J = $r($seller, 'POST', "/v1/mall/jobs/{$J['id']}/step", [])[1];
$check($J['state'] === 'done' && $J['ok'] === 118 && array_column($J['failed'], 'row') === [8, 100], '끝: 틀린 두 줄만 빠짐 ' . json_encode($J['failed']));
$check(($r($seller, 'GET', '/v1/mall/jobs')[1]['jobs'][0]['id'] ?? '') === $J['id'] && $db->one('SELECT rows_json FROM kg_mall_jobs WHERE id = ?', [$J['id']])['rows_json'] === null, '목록에 보이고 끝난 표는 지움');
foreach ($db->all("SELECT id FROM kg_mall_items WHERE JSON_UNQUOTE(JSON_EXTRACT(data, '$.name')) LIKE '일줄 상품%'") as $x) $r($seller, 'POST', "/v1/mall/items/{$x['id']}/remove", []);
// 업종과 첫 화면 모양
$check($r($seller, 'POST', '/v1/mall/shop', ['layout' => 'wide'] + $shop + $S)[1]['code'] === 'BAD_SHOP', '없는 모양 거절');
$lv = $r($seller, 'POST', '/v1/mall/shop', ['biz' => 'cafe', 'layout' => 'menu'] + $shop + $S)[1]; $check($lv['biz'] === 'cafe' && $lv['layout'] === 'menu', '업종·모양 저장');
$check(($r($seller, 'POST', '/v1/mall/shop', array_diff_key($shop + $S, ['layout' => 1, 'biz' => 1]))[1]['layout'] ?? '') === 'menu', '보내지 않으면 그대로');
$check($r($seller, 'POST', '/v1/mall/shop', ['skin' => '<style>'] + $shop + $S)[1]['code'] === 'BAD_SHOP' && $r($seller, 'POST', '/v1/mall/shop', ['skin' => 'neon'] + $shop + $S)[1]['code'] === 'BAD_SHOP', '정해진 스킨 이름만 받음');
$check(($r($seller, 'POST', '/v1/mall/shop', ['skin' => 'market'] + $shop + $S)[1]['skin'] ?? '') === 'market' && ($r($seller, 'POST', '/v1/mall/shop', array_diff_key($shop + $S, ['skin' => 1]))[1]['skin'] ?? '') === 'market', '스킨 저장, 보내지 않으면 그대로');
$r($seller, 'POST', '/v1/mall/shop', ['biz' => '', 'layout' => 'grid', 'skin' => 'basic'] + $shop + $S);
// 많이 사면 한 개에 덜 받기(도매가)
$check($r($seller, 'POST', '/v1/mall/items', ['id' => $id, 'sold' => 0, 'page' => $blocks, 'bulk' => [['from' => 3, 'off' => 500], ['from' => 2, 'off' => 900]]] + $item)[1]['code'] === 'BAD_BULK', '수량이 줄어드는 단계 거절');
$check($r($seller, 'POST', '/v1/mall/items', ['id' => $id, 'sold' => 0, 'page' => $blocks, 'bulk' => [['from' => 2, 'off' => 4950]]] + $item)[0] === 422, '할인을 겹쳐 100원 아래가 되면 판매 거절');
$check($r($seller, 'POST', '/v1/mall/items', ['id' => $id, 'sold' => 0, 'page' => $blocks, 'bulk' => [['from' => 3, 'off' => 500]]] + $item)[0] === 200, '많이 살 때 할인 저장');
// 새 스위치를 다 끄면(쇼핑몰만 켬) 75f44a6 때와 같다: 할인·장소·직원·모양 칸이 손님에게 안 가고, 값도 그대로, 새 포인트 길은 없음
$offApp = new App($db, $auth, new KgCouponClient($db, 3), false, (function () { $c = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor(); (new ReflectionProperty(Config::class, 'values'))->setValue($c, array_replace_recursive(Config::DEFAULTS, ['features' => ['shopmall' => 1], 'rateLimitPerMinute' => 10000])); return $c; })());
$offApp->mall->adminsFile = $app->mall->adminsFile;
$ro = fn (?string $who, string $m, string $p, ?array $b = null) => $call($offApp, $who, $m, $p, $b);
[$oc, $oo] = $ro($buyer, 'POST', '/v1/mall/orders', $order(['lines' => [['id' => $id, 'key' => '작음', 'qty' => 3]], 'expectTotal' => 15000]));
$check($oc === 200 && ($oo['lines'][0]['unit'] ?? 0) === 5000, '꺼지면 많이 살 때 할인 없음 ' . $oc . json_encode($oo['code'] ?? '')); if (isset($oo['id'])) $ro($buyer, 'POST', "/v1/mall/orders/{$oo['id']}/cancel", []);
$fo = $ro($buyer, 'GET', '/v1/mall')[1]; $po = array_values(array_filter($fo['products'], fn ($x) => $x['id'] === $id))[0] ?? []; $so = array_values(array_filter($fo['shops'], fn ($x) => $x['id'] === $S['id']))[0] ?? [];
$check($po && !array_intersect(array_keys($po), ['bulk', 'places', 'hold']) && $so && !array_intersect(array_keys($so), ['staff', 'biz', 'layout']), '꺼지면 손님 화면에 새 칸 없음 ' . json_encode(array_keys($so)));
$fn = $r($buyer, 'GET', '/v1/mall')[1]; $sn = array_values(array_filter($fn['shops'], fn ($x) => $x['id'] === $S['id']))[0] ?? []; $pn = array_values(array_filter($fn['products'], fn ($x) => $x['id'] === $id))[0] ?? [];
$check($sn && !isset($sn['staff']) && $pn && !isset($pn['places']) && !isset($pn['hold']) && isset($pn['bulk']), '켜져도 손님에게 직원 아이디·장소별 수량은 안 감');
$check($ro($seller, 'POST', '/v1/mall/items', ['id' => $id, 'sold' => 0, 'page' => $blocks, 'bulk' => [['from' => 2, 'off' => 100]], 'places' => [['name' => '창고', 'qty' => 9]], 'hold' => 1] + $item)[0] === 200
    && !(json_decode($db->one('SELECT data FROM kg_mall_items WHERE id = ?', [$id])['data'], true)['bulk'] ?? []) , '꺼지면 할인·장소 칸을 받지 않음');
foreach ([['POST', '/v1/activity/event', ['kind' => 'invite', 'ref' => str_repeat('a', 16)]], ['GET', '/v1/activity/events', null], ['POST', '/v1/activity/talk', ['n' => 3]], ['POST', '/v1/activity/ad-start', ['id' => 'x']], ['POST', '/v1/mall/jobs', ['type' => 'items', 'rows' => [[]]]], ['GET', '/v1/mall/ads/agency', null]] as [$m, $p, $b])
    $check(in_array($ro($buyer, $m, $p, $b)[0], [403, 404], true), "꺼지면 없는 길: $p");
$r($seller, 'POST', '/v1/mall/items', ['id' => $id, 'sold' => 0, 'page' => $blocks, 'bulk' => [['from' => 3, 'off' => 500]]] + $item);
$check($r($buyer, 'POST', '/v1/mall/orders', $order(['lines' => [['id' => $id, 'key' => '작음', 'qty' => 3]], 'expectTotal' => 15000]))[1]['code'] === 'PRICE_CHANGED', '할인 전 값으로는 거절');
[$bc, $bo] = $r($buyer, 'POST', '/v1/mall/orders', $order(['lines' => [['id' => $id, 'key' => '작음', 'qty' => 3]], 'expectTotal' => 13500]));
$check($bc === 200 && ($bo['lines'][0]['unit'] ?? 0) === 4500, '3개부터 한 개에 500원 덜 ' . $bc . json_encode($bo['code'] ?? ''));
$r($buyer, 'POST', "/v1/mall/orders/{$bo['id']}/cancel", []);
[$tc, $to] = $r($buyer, 'POST', '/v1/mall/orders', $order(['lines' => [['id' => $id, 'key' => '작음', 'qty' => 2]], 'expectTotal' => 10000]));
$check($tc === 200, '2개는 그대로 ' . $tc . json_encode($to['code'] ?? '')); if (isset($to['id'])) $r($buyer, 'POST', "/v1/mall/orders/{$to['id']}/cancel", []);
$r($seller, 'POST', '/v1/mall/items', ['id' => $id, 'sold' => 0, 'page' => $blocks, 'bulk' => []] + $item);

// 굿즈 샵: 확인 항목, 못 파는 것, 신고 3명이면 숨김, 스위치
$goods = ['name' => '시험 앨범', 'category' => '굿즈', 'categoryPath' => ['굿즈', '앨범'], 'goods' => ['ok' => true, 'used' => true, 'proof' => '가게 영수증이 있어요']] + $item;
$check(isset($r($buyer, 'GET', '/v1/mall/categories')[1]['tree']['굿즈']['앨범']), '굿즈 분류');
foreach (['동의 없음' => ['goods' => ['used' => false]], '동의가 글자' => ['goods' => ['ok' => 'true']], '종류 없음' => ['categoryPath' => ['굿즈']], '공연 표' => ['name' => '콘서트 티켓 2연석'], '당첨권' => ['keywords' => ['팬사인회 당첨']], '랜덤 상자' => ['page' => [['t' => 'text', 'text' => '랜덤박스 하나']]], '근거 칸' => ['goods' => ['ok' => true, 'proof' => '응모권 포함']]] as $why => $bad)
    $check($r($seller, 'POST', '/v1/mall/items', $bad + $goods)[1]['code'] === 'BAD_ITEM', "굿즈 거절: $why");
$check($r($seller, 'POST', '/v1/mall/items', ['status' => 'draft', 'goods' => []] + $goods)[0] === 200, '동의 전 임시 저장');
[$gc, $G] = $r($seller, 'POST', '/v1/mall/items', $goods); $gid = $G['id'] ?? '';
$check($gc === 200 && $G['goods'] === ['ok' => true, 'used' => true, 'proof' => '가게 영수증이 있어요'], '굿즈 올리기');
$check(!isset($r($seller, 'GET', "/v1/mall/items/$id")[1]['product']['goods']), '다른 상품에는 굿즈 칸 없음');
$offValues = (new ReflectionProperty(Config::class, 'values'))->getValue($cfg(1)); $offValues['features']['goodsshop'] = 0;
$offCfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor(); (new ReflectionProperty(Config::class, 'values'))->setValue($offCfg, $offValues);
$goodsOff = new App($db, $auth, new KgCouponClient($db, 3), false, $offCfg); $g0 = fn (string $who, string $m, string $p, ?array $b = null) => $call($goodsOff, $who, $m, $p, $b);
$gorder = $order(['lines' => [['id' => $gid, 'key' => '작음', 'qty' => 1]], 'expectTotal' => 5000]);
$check(in_array($gid, array_column($r($buyer, 'GET', '/v1/mall')[1]['products'], 'id'), true) && !in_array($gid, array_column($g0($buyer, 'GET', '/v1/mall')[1]['products'], 'id'), true) && in_array($id, array_column($g0($buyer, 'GET', '/v1/mall')[1]['products'], 'id'), true), '꺼지면 굿즈만 목록에서 빠짐');
$check($g0($buyer, 'GET', "/v1/mall/items/$gid")[0] === 404 && $g0($seller, 'GET', "/v1/mall/items/$gid")[0] === 200 && $g0($buyer, 'POST', '/v1/mall/orders', $gorder)[1]['code'] === 'GOODS_OFF', '꺼지면 상세와 주문도 막힘');
$check(!isset($g0($buyer, 'GET', '/v1/mall/categories')[1]['tree']['굿즈']) && $g0($seller, 'POST', '/v1/mall/items', $goods)[1]['code'] === 'GOODS_OFF', '꺼지면 못 올림');
$tell = fn (string $who, string $x, string $why = 'fake') => $r($who, 'POST', '/v1/reports', ['kind' => 'goods', 'targetId' => $x, 'reason' => $why, 'detail' => '']);
[, $fan] = $user('fan'); [, $fan2] = $user('fan2');
$check($tell($buyer, $id)[0] === 404 && $tell($seller, $gid)[1]['code'] === 'OWN_ITEM' && $tell($buyer, $gid, 'spam')[1]['code'] === 'BAD_REPORT', '굿즈 아닌 상품, 내 상품, 다른 사유는 신고 거절');
$check($tell($other, $gid)[1]['accepted'] === 1 && $tell($other, $gid)[1]['accepted'] === 0 && $tell($fan, $gid, 'brand')[0] === 200 && $r($fan, 'GET', "/v1/mall/items/$gid")[0] === 200, '두 명까지는 그대로 보임');
$tell($fan2, $gid, 'scam');
$check($r($buyer, 'GET', "/v1/mall/items/$gid")[0] === 404 && $r($buyer, 'POST', '/v1/mall/orders', $gorder)[1]['code'] === 'SOLD_OUT', '세 명이 신고하면 숨김');
$again = ['id' => $gid, 'sold' => 0] + $goods; $shown = fn () => array_values(array_filter($r($seller, 'GET', '/v1/mall/mine')[1]['products'], fn ($x) => $x['id'] === $gid))[0];
$check($r($seller, 'POST', '/v1/mall/items', $again)[1]['code'] === 'GOODS_HELD' && $r($seller, 'POST', '/v1/mall/items', ['category' => '식품', 'categoryPath' => ['식품']] + $again)[1]['code'] === 'GOODS_HELD' && $r($seller, 'POST', "/v1/mall/items/$gid/remove", [])[1]['code'] === 'GOODS_HELD' && ($shown()['held'] ?? false) === true, '막힌 상품은 다시 팔거나 분류를 바꾸거나 지울 수 없음');
$rep = new Kkb\Services\ReportSanctions($db); $rid = (int) $db->one("SELECT MIN(id) v FROM kg_community_reports WHERE kind = 'goods' AND target_id = ?", [$gid])['v'];
$db->tx(fn () => $rep->decide($rid, 'dismiss', []));
$check(!isset($shown()['held']) && $r($seller, 'POST', '/v1/mall/items', $again)[0] === 200 && $r($buyer, 'GET', "/v1/mall/items/$gid")[0] === 200, '문제없음이면 다시 팔 수 있음');
$tell($buyer, $gid); $rid = (int) $db->one("SELECT id v FROM kg_community_reports WHERE kind = 'goods' AND target_id = ? AND status = 'open'", [$gid])['v'];
$db->tx(fn () => $rep->decide($rid, 'hide', []));
$check($r($buyer, 'GET', "/v1/mall/items/$gid")[0] === 404 && $r($seller, 'POST', '/v1/mall/items', $again)[1]['code'] === 'GOODS_HELD', '관리자가 숨기면 한 건이어도 막힘');

// 마지막 하나를 두 사람이
$last = fn ($who) => $r($who, 'POST', '/v1/mall/orders', $order(['lines' => [['id' => $id, 'key' => '큼', 'qty' => 1]], 'expectTotal' => 7000]));
$a = $last($buyer); $b = $last($other); $check($a[0] === 200 && $b[1]['code'] === 'SOLD_OUT' && $stock()['큼'] === 0, '마지막 하나는 한 사람만');
$oid = $a[1]['id'];
$check($r($buyer, 'POST', "/v1/mall/items/$id/review", ['stars' => 5, 'text' => '좋아요'])[0] === 403, '받아 가기 전 후기 못 씀');
foreach (['accept', 'ready', 'picked'] as $act) $check($r($seller, 'POST', "/v1/mall/orders/$oid/$act", [])[0] === 200, "가게: $act");
$bal = fn () => (int) ($db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$buyerId])['balance'] ?? 0); $had = $bal();
$minePhoto = $r($buyer,'POST','/v1/mall/photos',['image'=>$jpg])[1]['src'];
$check($r($buyer,'POST',"/v1/mall/items/$id/review",['stars'=>5,'text'=>'사진','photos'=>[$src]])[0] === 422, '타인 사진 거절');
$check($r($buyer,'POST',"/v1/mall/items/$id/review",['stars'=>5,'text'=>'사진','photos'=>[$minePhoto,$minePhoto]])[0] === 422, '중복 거절');
$check(in_array($id,array_column($app->mall->front($buyerId,['category'=>'식품','middle'=>'가공식품','small'=>'잼'])['products'],'id'),true),'3단계 검색');
$check(!in_array($id,array_column($app->mall->front($buyerId,['category'=>'식품','middle'=>'가공식품','small'=>'과자'])['products'],'id'),true),'다른 분류 제외');
$legacy = bin2hex(random_bytes(16));
$db->run("INSERT INTO kg_store_orders(id,user_id,store_id,store_name,lines_json,total,pickup_at,pickup_code,status) VALUES (?,?,?,?, '[]',15,NOW(),'1449','picked')",[$legacy,$buyerId,substr($legacy,0,16),'demo']);
$stores = Kkb\Services\AdminOrderList::page($db,['source'=>'store','channel'=>'pickup','state'=>'picked']);
$check(in_array($legacy,array_column($stores['rows'],'id'),true),'관리자 매장 픽업 필터');
$db->run("DELETE FROM kg_store_orders WHERE id=?",[$legacy]);
$all = Kkb\Services\AdminOrderList::page($db,['source'=>'mall','limit'=>'1']);
$check(count($all['rows'])===1 && !isset($all['rows'][0]['pickup_code']), '관리자 최소 목록');
$check(in_array($r($buyer,'GET','/v1/admin/all-orders')[0],[401,503],true),'구매자 관리자 목록 금지');
$check($r($buyer, 'GET', "/v1/mall/items/$id")[1]['canReview'] === true && $r($buyer, 'POST', "/v1/mall/items/$id/review", ['stars' => 4, 'text' => '맛있어요','photos'=>[$minePhoto]])[0] === 200 && $bal() === $had, '받아 간 뒤 후기, 포인트 없음');
$db->run('UPDATE kg_mall_photos SET created_at=created_at - INTERVAL 2 DAY WHERE user_id=?',[$buyerId]);
$r($buyer,'POST','/v1/mall/photos',['image'=>$jpg]);
$check(is_file("$dir/$minePhoto"),'후기 사진 보존');
$check($r($buyer, 'POST', "/v1/mall/items/$id/review", ['stars' => 1, 'text' => '또'])[0] === 403, '주문마다 한 번');
$d = $r($other, 'GET', "/v1/mall/items/$id")[1]; $check((float) $d['product']['stars'] === 4.0 && $d['reviews'][0]['option'] === '큼' && $d['reviews'][0]['photos'] === [$minePhoto], '별점과 옵션 및 사진');
// 후기: 쓴 사람만 지우고, 관리자는 숨기고 다시 보이게 한다(숨기면 별점에서도 빠짐)
$rv = $d['reviews'][0]; $check(!$rv['mine'] && $r($buyer, 'GET', "/v1/mall/items/$id")[1]['reviews'][0]['mine'] === true, '내 후기 표시');
$x1 = $r($other, 'POST', "/v1/mall/items/$id/reviews/{$rv['id']}/remove", []); $x2 = $r($seller, 'POST', "/v1/mall/review/reviews/$id/{$rv['id']}/hide", ['reason' => '시험']);
$check($x1[0] === 404 && $x2[0] === 403, '남의 후기는 못 지우고, 관리자만 숨김 ' . json_encode([$x1, $x2, $rv['id']], JSON_UNESCAPED_UNICODE));
$check($r($boss, 'POST', "/v1/mall/review/reviews/$id/{$rv['id']}/hide", ['reason' => '욕설'])[0] === 200 && $r($other, 'GET', "/v1/mall/items/$id")[1]['reviews'] === [] && (int) $r($other, 'GET', "/v1/mall/items/$id")[1]['product']['reviews'] === 0
    && count($r($boss, 'GET', '/v1/mall/review/reviews')[1]['rows']) === 1, '관리자가 숨기면 손님에게 안 보이고 숨긴 목록에 있음');
$check($r($boss, 'POST', "/v1/mall/review/reviews/$id/{$rv['id']}/show", ['reason' => '오해'])[0] === 200 && count($r($other, 'GET', "/v1/mall/items/$id")[1]['reviews']) === 1, '다시 보이기');
$check($r($boss, 'POST', "/v1/mall/review/reviews/$id/{$rv['id']}/hide", ['reason' => ' '])[1]['code'] === 'BAD_REASON', '숨길 때 까닭 필요');
$check($r($boss, 'POST', "/v1/mall/review/reviews/$id/{$rv['id']}/hide", ['reason' => ['a']])[0] === 422, '까닭은 글자만');
$check((int) $db->one("SELECT COUNT(*) n FROM kg_admin_audit WHERE ip_hash = 'mall-review' AND action IN ('review.hide','review.show')")['n'] === 2, '숨기기 기록');
// 숨긴 후기를 쓴 사람이 지워도 숨김은 남고 같은 주문으로 다시 못 쓴다. 사진도 지운다
$r($boss, 'POST', "/v1/mall/review/reviews/$id/{$rv['id']}/hide", ['reason' => '광고']);
$check($r($buyer, 'POST', "/v1/mall/items/$id/reviews/{$rv['id']}/remove", [])[0] === 200 && (int) $db->one('SELECT hidden FROM kg_mall_reviews WHERE item_id = ?', [$id])['hidden'] === 1
    && $r($buyer, 'POST', "/v1/mall/items/$id/review", ['stars' => 5, 'text' => '다시'])[0] === 403 && !is_file("$dir/$minePhoto") && !$db->one('SELECT 1 FROM kg_mall_photos WHERE file = ?', [basename($minePhoto)]), '숨긴 후기 지우기: 숨김 유지·다시 못 씀·사진 지움');
$check($r($boss, 'POST', "/v1/mall/review/reviews/$id/{$rv['id']}/show", ['reason' => '실수'])[1]['code'] === 'REVIEW_EMPTIED', '쓴 사람이 비운 후기는 다시 보이게 못 함');
// 다른 곳(상품 상세)에서 쓰는 사진은 지우지 않는다
$inUse = new ReflectionMethod($app->mall, 'photoInUse');
$db->run('UPDATE kg_mall_items SET draft_page = ? WHERE id = ?', ['{"src":"uploads/shared-x.jpg"}', $id]);
$check($inUse->invoke($app->mall, 'shared-x.jpg') && !$inUse->invoke($app->mall, 'nobody-uses.jpg'), '다른 곳에서 쓰는 사진은 남김');

// 문의
$r($buyer, 'POST', "/v1/mall/items/$id/ask", ['text' => '비밀 질문', 'secret' => true]);
$ask = $r($seller, 'GET', '/v1/mall/mine')[1]['asks'][0];
$check($ask['text'] === '비밀 질문' && $r($other, 'POST', "/v1/mall/asks/{$ask['id']}/answer", ['text' => 'x'])[0] === 404 && $r($seller, 'POST', "/v1/mall/asks/{$ask['id']}/answer", ['text' => '비밀 답'])[0] === 200, '답은 가게 주인만');
$check(!str_contains(json_encode($r($other, 'GET', "/v1/mall/items/$id")[1], JSON_UNESCAPED_UNICODE), '비밀 ') && $r($buyer, 'GET', "/v1/mall/items/$id")[1]['asks'][0]['answer'] === '비밀 답', '비밀 문의는 남에게 안 보임');
$check($r($other, 'POST', "/v1/mall/items/$id/remove", [])[0] === 404, '남의 상품은 못 지움');

// 쓰지 않는 사진 정리, 이름을 바꾸면 다시 심사, 탈퇴
$junk = $r($seller, 'POST', '/v1/mall/photos', ['image' => $jpg])[1]['src']; $db->run('UPDATE kg_mall_photos SET created_at = created_at - INTERVAL 2 DAY WHERE user_id = ?', [$sellerId]); $r($seller, 'POST', '/v1/mall/photos', ['image' => $jpg]);
$check(is_file("$dir/$junk"), '사진 올리기는 정리하지 않음(새벽 작업만)');
\Kkb\Services\Mall::sweepOrphans($db, "$dir/uploads");
$check(!is_file("$dir/$junk") && is_file("$dir/$src"), '새벽 정리는 안 쓰는 사진만 지움');
// 주인이 비워진 사진: 다른 가게에서 쓰고 있으면 남기고, 아무 데도 없으면 지운다
$orphanUsed = basename($r($seller, 'POST', '/v1/mall/photos', ['image' => $jpg])[1]['src']); $orphanFree = basename($r($seller, 'POST', '/v1/mall/photos', ['image' => $jpg])[1]['src']);
$db->run("UPDATE kg_mall_photos SET user_id = '', created_at = created_at - INTERVAL 2 DAY WHERE file IN (?, ?)", [$orphanUsed, $orphanFree]);
$shopData = $db->one('SELECT id, data FROM kg_mall_shops WHERE owner_id = ? LIMIT 1', [$sellerId]);
$db->run('UPDATE kg_mall_shops SET data = CONCAT(data, ?) WHERE id = ?', [' ' . $orphanUsed, $shopData['id']]); // 다른 회원(판매자)의 가게가 이 사진을 쓴다
$t0 = microtime(true); $r($buyer, 'POST', '/v1/mall/photos', ['image' => $jpg]); $upSec = microtime(true) - $t0;
$check(is_file("$dir/uploads/$orphanFree"), '사진을 올릴 때는 주인이 비워진 사진을 건드리지 않음(새벽 작업이 정리)');
$check($upSec < 1.0, '사진 올리기는 1초 안 ' . round($upSec, 3));
\Kkb\Services\Mall::sweepOrphans($db, "$dir/uploads");
$db->run('UPDATE kg_mall_shops SET data = ? WHERE id = ?', [$shopData['data'], $shopData['id']]);
$check(!is_file("$dir/uploads/$orphanFree") && is_file("$dir/uploads/$orphanUsed"), '주인 없는 사진은 다른 가게에서 쓰면 남기고, 안 쓰면 지움');
$draftOnly = basename($r($seller, 'POST', '/v1/mall/photos', ['image' => $jpg])[1]['src']);
$db->run('UPDATE kg_mall_photos SET created_at = created_at - INTERVAL 2 DAY WHERE file = ?', [$draftOnly]);
$dItem = $db->one('SELECT i.id, i.draft_page FROM kg_mall_items i JOIN kg_mall_shops s ON s.id = i.shop_id WHERE s.owner_id = ? LIMIT 1', [$sellerId]);
$db->run('UPDATE kg_mall_items SET draft_page = ? WHERE id = ?', [json_encode(['src' => "uploads/$draftOnly"]), $dItem['id']]);
\Kkb\Services\Mall::sweepOrphans($db, "$dir/uploads");
$db->run('UPDATE kg_mall_items SET draft_page = ? WHERE id = ?', [$dItem['draft_page'], $dItem['id']]);
$check(is_file("$dir/uploads/$draftOnly"), '임시 저장한 상세에만 있는 사진은 지우지 않음');
$o = $r($buyer, 'POST', '/v1/mall/orders', $order(['lines' => [['id' => $id, 'key' => '작음', 'qty' => 1]], 'expectTotal' => 5000]))[1];
$check($r($seller, 'POST', '/v1/me/withdraw', ['confirm' => '탈퇴'])[1]['code'] === 'STORE_OWNER', '진행 중 주문이 있으면 가게 주인은 탈퇴 못 함');
$talkShop=Kkb\Services\Game::uuid();
$db->run("INSERT INTO kg_talk_shops VALUES (?,?,?,'test','test',1)",[$talkShop,'!'.$talkShop,$sellerId]);
$db->run("INSERT INTO kg_shop_orders(shop_id,buyer_id,channel,state,lines_json,total,created_ms,updated_ms,parcel_no) VALUES (?,?,'parcel','shipped','[]',123,1,1,'test')",[$talkShop,$buyerId]);
$keepPhoto = $r($buyer,'POST','/v1/mall/photos',['image'=>$jpg])[1]['src'];
$check(($r($buyer,'POST','/v1/me/withdraw',['confirm'=>'탈퇴'])[1]['code']??'')==='ACTIVE_ORDER' && is_file("$dir/$keepPhoto"),'진행 중 탈퇴 거절과 사진 유지');
$db->run("UPDATE kg_shop_orders SET state='done' WHERE shop_id=?",[$talkShop]);
$check($r($buyer, 'POST', '/v1/me/withdraw', ['confirm' => '탈퇴'])[0] === 200 && $stock()['작음'] === 3 && $db->one('SELECT status, user_id, memo FROM kg_mall_orders WHERE id = ?', [$o['id']])['status'] === 'canceled' && !$db->one('SELECT 1 FROM kg_mall_orders WHERE user_id = ?', [$buyerId]), '손님이 탈퇴하면 주문을 취소하고 재고를 돌려줌');
$check($r($seller, 'POST', '/v1/mall/shop', ['name' => '다른 이름'] + $shop)[1]['status'] === 'PENDING' && $r($other, 'GET', "/v1/mall/items/$id")[0] === 404, '이름을 바꾸면 다시 확인 대기');
foreach (['kg_favorites','kg_mall_claims','kg_mall_reviews','kg_mall_asks','kg_mall_photos'] as $t)
    $check(!$db->one("SELECT 1 FROM $t WHERE user_id=?",[$buyerId]),"withdraw $t");
$check(!is_file("$dir/$minePhoto") && is_file("$dir/$src"),'구매자 사진만 삭제');
$check((bool)$db->one('SELECT 1 FROM kg_shop_orders WHERE shop_id=? AND buyer_id<>? AND parcel_no IS NULL AND total=123',[$talkShop,$buyerId]),'톡 거래와 구매자 분리');
$check((bool)$db->one("SELECT 1 FROM kg_mall_orders WHERE id=? AND shipping_json IS NULL AND memo=''",[$sid]),'배송지와 메모 제거');
$check(!array_key_exists('talk',$sellerOrders()[$sid]), '탈퇴한 손님 톡 숨김');
$check($r($seller, 'POST', '/v1/me/withdraw', ['confirm' => '탈퇴'])[0] === 200 && !$db->one('SELECT 1 FROM kg_mall_items WHERE id = ?', [$id]), '가게 주인이 탈퇴하면 가게와 상품을 지움');

$check(!is_file("$dir/$src") && $db->one("SELECT 1 FROM kg_talk_shops WHERE id=? AND owner_id<>? AND biz=''",[$talkShop,$sellerId]),'가게 식별 정보와 사진 삭제');
foreach (glob("$dir/uploads/*") as $f) unlink($f); @rmdir("$dir/uploads"); unlink("$dir/admins.json"); rmdir($dir);
echo "mall: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
