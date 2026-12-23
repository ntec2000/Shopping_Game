<?php
declare(strict_types=1);
require __DIR__.'/../src/autoload.php';
use Kkb\{App,Config,Db};
use Kkb\Http\Request;
use Kkb\Auth\DevHeaderAuth as Auth;
use Kkb\Pay\{Gateway,TestGateway};

if (!str_contains(getenv('KG_DB_DSN'),'dbname=kg_test')) throw new Exception('시험 DB 필요');
$db=new Db(getenv('KG_DB_DSN'),getenv('KG_DB_USER'),getenv('KG_DB_PASS'));
$cfg=(new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
(new ReflectionProperty(Config::class,'values'))->setValue($cfg,array_replace_recursive(Config::DEFAULTS,
    ['features'=>['shopmall'=>1,'pay'=>1,'membership'=>1,'adcpc'=>1,'liveauction'=>1,'adslots'=>1,'adagency'=>1,'activity'=>1,'actevents'=>1]]));
$app=new App($db,new Auth(),new Kkb\Coupons\KgCouponClient($db,3),false,$cfg);
if (isset($argv[1])) {
    [$worker,$who,$route,$payload,$start]=array_slice($argv,1);
    if ($worker==='pay') $app->gateway=TestGateway::select('dev','test',true,'',['HTTP_HOST'=>'localhost','REMOTE_ADDR'=>'127.0.0.1']);
    while(microtime(true)<(float)$start) usleep(1000);
    [$status,$response]=$app->handle(new Request('POST','/v1/'.$route,['authorization'=>"Bearer dev-$who",'idempotency-key'=>bin2hex(random_bytes(12))],str_replace('"ref":"rand"','"ref":"'.bin2hex(random_bytes(16)).'"',base64_decode($payload))));
    echo json_encode([$status,$response]);exit;
}
function race(string $type,array $users,string $route,array $body):array {
    $jobs=[];$start=microtime(true)+1;
    foreach ($users as $who) {
        $p=proc_open([PHP_BINARY,__FILE__,$type,(string)$who,$route,base64_encode(json_encode($body)),(string)$start],[1=>['pipe','w']],$pipes);
        $jobs[]=[$p,$pipes[1]];
    }
    $out=[];
    foreach ($jobs as [$p,$pipe]) {
        $out[]=json_decode(stream_get_contents($pipe),true,32,JSON_THROW_ON_ERROR);
        fclose($pipe);ok(proc_close($p)===0);
    }
    return $out;
}
$n=0;
function ok(bool $b):void {global $n; ++$n; if (!$b) throw new Exception("검사 $n 실패");}
function ask(int $u,string $path,?array $body=null,int $want=200,array $q=[],?string $key=null):array {
    global $app;
    [$s,$r]=$app->handle(new Request($body===null?'GET':'POST','/v1/'.$path,
        ['authorization'=>"Bearer dev-$u",'idempotency-key'=>$key??bin2hex(random_bytes(12))],$body===null?'':json_encode($body),$q));
    if ($s!==$want) throw new Exception("$path $s ".json_encode($r,JSON_UNESCAPED_UNICODE));
    ok(true);return $r;
}
$u=random_int(10000000,90000000); $shop=bin2hex(random_bytes(8)); $admin=$u+2;
$db->run('INSERT INTO kg_matrix_accounts(matrix_user_id,user_id) VALUES(?,?)',['@seller'.$u.':example.invalid',Auth::uuidFor($u)]);
$mx='@test'.$admin.':example.invalid';
$db->run('INSERT INTO kg_matrix_accounts(matrix_user_id,user_id) VALUES(?,?)',[$mx,Auth::uuidFor($admin)]);
$app->mall->adminsFile=tempnam(sys_get_temp_dir(),'review');
file_put_contents($app->mall->adminsFile,json_encode(['owner'=>$mx]));
register_shutdown_function(fn()=>unlink($app->mall->adminsFile));
$db->run("INSERT INTO kg_mall_shops(id,owner_id,status,data) VALUES(?,?,'APPROVED',?)",[$shop,Auth::uuidFor($u),'{"name":"시험"}']);
$local=['HTTP_HOST'=>'localhost','REMOTE_ADDR'=>'127.0.0.1'];
ok(TestGateway::select('production','test',true,'',$local)->name()==='');
ok(TestGateway::select('dev','test',true,'',['HTTP_HOST'=>'example.invalid']+$local)->name()==='');
ok(!ask($u,'pay/info')['on']);
$app->gateway=TestGateway::select('dev','test',true,bin2hex(random_bytes(32)),$local);
$buy=['kind'=>'adcharge','ref'=>$shop,'amount'=>5000];
ask($u+1,'pay/orders',$buy,404);
$p='pay/orders/'.ask($u,'pay/orders',$buy)['id'];
ask($u+1,$p,null,404);
foreach ([1,2] as $_) ok(ask($u,$p.'/confirm',['token'=>'test-ok'])['state']==='paid');
ok((int)$db->one('SELECT SUM(delta) n FROM kg_ad_ledger WHERE store_id=?',[$shop])['n']===5000);
$refund='mall/review/payments/'.basename($p).'/refund';
ask($admin,$refund,['reason'=>'시험','amount'=>1000]);
ask($admin,$refund,['reason'=>'시험','amount'=>4001],409);
ok(ask($u,$p)['refunded']===1000);
ask($u,'pay/webhook/test',[],403);
$test=$app->gateway;
$app->gateway=new class implements Gateway {
    public bool $bad=false,$cancelled=false;
    public function name():string{return 'test';}
    public function client(array $order):array{return [];}
    public function approve(string $token,array $order):array{throw new RuntimeException();}
    public function lookup(array $order):array{return ['id'=>$order['id'],'amount'=>$order['amount']+(int)$this->bad,'txn'=>$order['id'],'state'=>'paid'];}
    public function cancel(array $order,int $amount,string $key):bool{return $this->cancelled=true;}
    public function refundState(array $order,string $key):?string{return 'done';}
    public function webhook(array $headers,string $body):string{return json_decode($body,true)['id'];}
};
$id=ask($u,'pay/orders',$buy)['id'];
ask($u,'pay/webhook/test',compact('id'));
ask($u,'pay/webhook/test',compact('id'));
ok(ask($u,"pay/orders/$id")['state']==='paid');
foreach ([false,true] as $bad) {
    $app->gateway->bad=$bad;
    $id=ask($u,'pay/orders',$buy)['id'];
    ok(ask($u,"pay/orders/$id/confirm",['token'=>'timeout'])['state']===($bad?'failed':'paid'));
}
ok($app->gateway->cancelled);
$app->gateway=$test;
$talkShop=Kkb\Services\Game::uuid();
$db->run("INSERT INTO kg_talk_shops VALUES (?,?,?,'test','test',1)",[$talkShop,'!'.$talkShop,Auth::uuidFor($u)]);
foreach (['deposit'=>500,'ticket'=>0] as $kind=>$deposit) {
    $now=$db->nowMs();
    $db->run("INSERT INTO kg_shop_orders(shop_id,buyer_id,channel,lines_json,total,deposit,at_ms,created_ms,updated_ms)
        VALUES (?,?,'visit','[]',3000,?,?,?,?)",[$talkShop,Auth::uuidFor($u),$deposit,$now+3600000,$now,$now]);
    $ref=$db->pdo->lastInsertId();
    $order=ask($u,'pay/orders',compact('kind','ref')+['amount'=>1]);
    $path='pay/orders/'.$order['id'];
    ok($order['amount']===($deposit?:3000));
    ok(ask($u,$path.'/confirm',['token'=>'test-ok'])['state']==='paid');
    ok($db->one('SELECT pay_state FROM kg_shop_orders WHERE id=?',[$ref])['pay_state']==='paid');
    $refund=ask($u,$path.'/cancel',['reason'=>'이용 전 취소']);
    ok($refund['state']==='refunded' && $refund['refunded']===$order['amount']);
}
$sale=['title'=>'시험','startPrice'=>2000,'step'=>100,'seconds'=>60];
ask($u+1,'live-auctions',$sale,403);
$s=ask($u,'live-auctions',$sale);
$path='live-auctions/'.$s['id'];$q=['key'=>$s['key']];
ask($u,$path,null,404,['key'=>'bad']);
ask($u,$path.'/bids',$q+['price'=>2100],403);
$end=$db->nowMs()+6000;
$db->run('UPDATE kg_stream_sales SET ends=? WHERE id=?',[$end,$s['id']]);
$k=bin2hex(random_bytes(8));
foreach ([1,2] as $_) ok(ask($u+1,$path.'/bids',$q+['price'=>2100],200,[],$k)['endsAt']===$end+10000);
ask($u+1,$path.'/bids',$q+['price'=>2200],409);
ask($u+2,$path.'/bids',$q+['price'=>2100],409);
ask($u,$path.'/cancel',$q,409);
$db->run('UPDATE kg_stream_sales SET ends=1 WHERE id=?',[$s['id']]);
foreach ([1,2] as $_) ok(ask($u+1,$path,null,200,$q)['state']==='closed');
ok($db->one("SELECT COUNT(*) n FROM kg_mall_orders WHERE shop_id=? AND pay_state='pending'",[$shop])['n']===1);
$s=ask($u,'live-auctions',$sale);
$codes=array_column(race('bid',[$u+1,$u+2],'live-auctions/'.$s['id'].'/bids',['key'=>$s['key'],'price'=>2100]),0);
sort($codes);ok($codes===[200,409]);
$id=ask($u,'pay/orders',$buy)['id'];
ok(array_column(race('pay',[$u,$u],"pay/orders/$id/confirm",['token'=>'test-ok']),0)===[200,200]);
ok(count(ask($u,"pay/orders/$id")['events'])===3); // ready, checking(승인 전), paid
$id=ask($u,'pay/orders',['kind'=>'membership','amount'=>1])['id'];
foreach ([1,2] as $_) ok(ask($u,"pay/orders/$id/confirm",['token'=>'test-ok'])['amount']===9900);
ok(ask($u,'membership')['active'] && ask($u,'pay/info')['charged']===9900);
ok(ask($u,'rewards/summary')['points']===0);
ok(Kkb\Pay\Membership::winRate($db,Auth::uuidFor($u+1))===100);
ok(Kkb\Pay\Membership::winRate($db,Auth::uuidFor($u))===10);
ask($admin,"mall/review/payments/$id/refund",['amount'=>9900,'reason'=>'시험'],409);
$ad=['title'=>'시험','url'=>'#/shop','keywords'=>[$shop],'cpc'=>100,'dailyLimit'=>100];
$c=ask($u,'mall/ads/campaigns',$ad)['campaigns'][0]['id'];
ask($u,"mall/review/campaigns/$c/approve",[],403);
ask($admin,"mall/review/campaigns/$c/approve",[]);
ok(ask($u,'ads/search',null,200,['q'=>$shop])['ads'][0]['label']==='광고');
ok(ask($u,'ads/click',['id'=>$c])['charged']===0);
$clicks=race('click',[$u+1,$admin],'ads/click',['id'=>$c]);
ok(array_sum(array_column(array_column($clicks,1),'charged'))===100);
$rep=ask($u,'mall/ads/report',null,200,['days'=>'7']); ok(count($rep['rows'])===1&&$rep['rows'][0]['clicks']===1&&$rep['rows'][0]['cost']===100);
$sh=ask($admin,'mall/review/ads-sheet',null,200,['month'=>substr(Kkb\Db::kstDay($db->nowMs()),0,7)]); ok($sh['total']['cost']===100&&$sh['rows'][0]['clicks']===1&&str_contains($sh['note'],'청구'));
ask($u,'mall/review/ads-sheet',null,403,['month'=>'2026-12']); ask($admin,'mall/review/ads-sheet',null,422,['month'=>'2026-13']);
// 광고 자리 예약판: 내일부터 60일, 같은 날 한 번, 관리자 승인, 하루 3자리, 승인된 날에 맨 위 띠로
$today=Kkb\Db::kstDay($db->nowMs()); $day=fn(int $n)=>date('Y-m-d',strtotime("$today +$n days"));
ask($u,'mall/ads/slots',['day'=>$today,'title'=>'오늘'],422); ask($u,'mall/ads/slots',['day'=>$day(61),'title'=>'멀리'],422); ask($u,'mall/ads/slots',['day'=>$day(3),'title'=>'카지노 할인'],422);
$sl=ask($u,'mall/ads/slots',['day'=>$day(3),'title'=>'  골목   빵집 ','body'=>'갓 구운 빵']); ok($sl['state']==='pending'&&$sl['title']==='골목 빵집');
ask($u,'mall/ads/slots',['day'=>$day(3),'title'=>'또'],409);
ask($u,'mall/review/ad-slots',null,403); $pend=ask($admin,'mall/review/ad-slots')['slots']; ok(count($pend)===1&&$pend[0]['taken']===0);
ask($admin,"mall/review/ad-slots/{$sl['id']}/approve",[]);
$db->run("INSERT INTO kg_ad_slots (id,shop_id,day,title,body,state,created_at) VALUES (?,?,?,?,?,'approved',NOW(3)),(?,?,?,?,?,'approved',NOW(3))",[str_repeat('a',32),'s00000000000000a',$day(5),'x','','approved'===''?'':str_repeat('b',32),'s00000000000000b',$day(5),'y','']);
$db->run("INSERT INTO kg_ad_slots (id,shop_id,day,title,body,state,created_at) VALUES (?,?,?,?,?,'approved',NOW(3))",[str_repeat('c',32),'s00000000000000c',$day(5),'z','']);
ask($u,'mall/ads/slots',['day'=>$day(5),'title'=>'꽉 참'],409);
$bd=ask($u,'mall/ads/slots',null,200,['month'=>substr($day(3),0,7)]); ok(count($bd['mine'])===1&&$bd['mine'][0]['state']==='approved'&&$bd['perDay']===3);
$db->run('UPDATE kg_ad_slots SET day=? WHERE id=?',[$today,$sl['id']]);
$top=array_values(array_filter(ask($u,'ads')['ads'],fn($a)=>str_starts_with($a['id'],'slot-'))); ok(count($top)===1&&$top[0]['title']==='골목 빵집'&&str_starts_with($top[0]['href'],'#/mall?shop='));
ask($u,"mall/ads/slots/{$sl['id']}/cancel",[],404);
$db->run("UPDATE kg_ad_slots SET state='canceled'");
// 활동 포인트를 한꺼번에 보내도 1분 한도(10P짜리는 3번)를 넘지 않는다
$paid=array_filter(race('evt',array_fill(0,8,$u),'activity/event',['kind'=>'media','ref'=>'rand']),fn($x)=>$x[0]===200&&$x[1]['credited']>0);
ok(count($paid)===3);
// 광고 대행 신청: 신청 → 관리자 확인 → 진행 → 끝, 돈 없음
ask($u,'mall/ads/agency',['goal'=>'money'],422); ask($u,'mall/ads/agency',['goal'=>'visit','memo'=>'바카라 홍보'],422);
$ag=ask($u,'mall/ads/agency',['goal'=>'visit','memo'=>' 점심 손님을 늘리고 싶어요 ']); ok($ag['state']==='received'&&$ag['memo']==='점심 손님을 늘리고 싶어요');
ask($u,'mall/ads/agency',['goal'=>'order'],409); ask($u+1,"mall/ads/agency/{$ag['id']}/cancel",[],404);
ask($u,'mall/review/ad-agency',null,403); ok(count(ask($admin,'mall/review/ad-agency')['requests'])===1);
ask($admin,"mall/review/ad-agency/{$ag['id']}",['state'=>'done'],409); ask($admin,"mall/review/ad-agency/{$ag['id']}",['state'=>'reviewing']); ask($admin,"mall/review/ad-agency/{$ag['id']}",['state'=>'working','note'=>'다음 주 시작']);
ask($u,"mall/ads/agency/{$ag['id']}/cancel",[],404); ask($admin,"mall/review/ad-agency/{$ag['id']}",['state'=>'rejected'],422);
ok(ask($u,'mall/ads/agency')['requests'][0]['state']==='working'&&ask($u,'mall/ads/agency')['requests'][0]['note']==='다음 주 시작');
ask($admin,"mall/review/ad-agency/{$ag['id']}",['state'=>'done']); ok(ask($admin,'mall/review/ad-agency')['requests']===[]);
ask($u+1,"mall/ads/campaigns/$c/pause",[],404);
ask($u,"mall/ads/campaigns/$c/pause",[]);
$ad=['id'=>ask($u,'ads')['ads'][0]['id']];
ask($u,'ads/view',$ad);ask($u,'ads/confirm',$ad,429);
$db->run('UPDATE kg_ad_views SET started=started-6000 WHERE uid=?',[Auth::uuidFor($u)]);
$confirms=race('confirm',[$u,$u],'ads/confirm',$ad);
ok(array_sum(array_column(array_column($confirms,1),'awarded'))===10);
ok(ask($u,'ads/confirm',$ad)['awarded']===0);
ask($u,'ads/view',['id'=>'no-ad'],404);
echo "Core2220 $n passed\n";
