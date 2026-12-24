<?php
declare(strict_types=1);
require __DIR__.'/../src/autoload.php';
use Kkb\{App,Config,Db};
use Kkb\Http\Request;
use Kkb\Auth\DevHeaderAuth as Auth;

if (!str_contains(getenv('KG_DB_DSN'),'dbname=kg_test')) throw new Exception('시험 DB 필요');
$db=new Db(getenv('KG_DB_DSN'),getenv('KG_DB_USER'),getenv('KG_DB_PASS'));
$cfg=(new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
(new ReflectionProperty(Config::class,'values'))->setValue($cfg,array_replace_recursive(Config::DEFAULTS,
    ['features'=>['shoporders'=>1,'designadmin'=>1,'mehome'=>1,'shopreviews'=>1,'shopdashboard'=>1,'slots'=>1,'shopqr'=>1,'shopdeals'=>1,'shopmall'=>1,'pay'=>1,'membership'=>1,'adcpc'=>1,'liveauction'=>1]]));
$app=new App($db,new Auth(),new Kkb\Coupons\KgCouponClient($db,3),false,$cfg);
if (isset($argv[1])) {
    [$worker,$who,$route,$payload,$start]=array_slice($argv,1);
    while(microtime(true)<(float)$start) usleep(1000);
    [$status,$response]=$app->handle(new Request('POST','/v1/'.$route,['authorization'=>"Bearer dev-$who",'idempotency-key'=>bin2hex(random_bytes(12))],base64_decode($payload)));
    echo json_encode([$status,$response]);exit;
}
function race(string $type,array $users,string $route,array $body):array {
    $jobs=[];$start=microtime(true)+1;
    foreach ($users as $who) {
        $p=proc_open([PHP_BINARY,__FILE__,$type,(string)$who,$route,base64_encode(json_encode((object)$body)),(string)$start],[1=>['pipe','w']],$pipes);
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
        ['authorization'=>"Bearer dev-$u",'idempotency-key'=>$key??bin2hex(random_bytes(12))],$body===null?'':json_encode((object)$body),$q));
    if ($s!==$want) throw new Exception("$path $s ".json_encode($r,JSON_UNESCAPED_UNICODE));
    ok(true);return $r;
}
$u=random_int(10000000,90000000); $shop=bin2hex(random_bytes(8)); $admin=$u+2;

$shop=Kkb\Services\Game::uuid();
foreach(range($u,$u+4) as $i)
    $db->run('INSERT INTO kg_matrix_accounts(matrix_user_id,user_id) VALUES(?,?)',['@test'.$i.':example.invalid',Auth::uuidFor($i)]);
$db->run("INSERT INTO kg_talk_shops VALUES (?,?,?,'test','test',1)",[$shop,'!'.$shop,Auth::uuidFor($u)]);
$a=$u+1;$b=$u+2;
$deal=['shop'=>$shop,'title'=>'test','kind'=>'group','area'=>'A','cat'=>'B','stock'=>2,'perPerson'=>1,
    'steps'=>[['goal'=>1,'now'=>300],['goal'=>2,'now'=>200]],'was'=>500,'until'=>$db->nowMs()+100000];
ask($a,'shop-deals',$deal,404);
$path='shop-deals/'.($id=ask($u,'shop-deals',$deal)['id']);
ask($a,$path.'/join',['qty'=>-1],422);
ask($a,$path.'/join',['qty'=>10000000000],422);
$key=bin2hex(random_bytes(12));
foreach([1,2] as $_)ok(ask($a,$path.'/join',['qty'=>1],200,[],$key)['joined']===1);
ok(ask($a,$path.'/leave',[])['left']===2);
ask($a,$path.'/join',['qty'=>1]);
$status=array_column(race('join',[$b,$u+3],$path.'/join',['qty'=>1]),0);sort($status);ok($status===[200,409]);
ok(ask($a,$path)['now']===200);
ask($a,$path.'/close',[],404);
ask($u,$path.'/close',[]);
$buy=['shop'=>$shop,'deal'=>$id,'total'=>1];
$o=ask($a,'shop-orders',$buy);ok($o['total']===200);
ask($a,'shop-orders',$buy,409);
$bad=ask($u,'shop-deals',$deal)['id'];
$db->run('UPDATE kg_shop_deals SET ends=? WHERE id=?',[$db->nowMs(),$bad]);
ask($a,"shop-deals/$bad/join",['qty'=>1],409);
ok(ask($a,"shop-deals/$bad")['state']==='failed');
$p='shop-orders/'.$o['id'];
ask($u,$p.'/accept',[]);
ask($b,$p.'/code',[],404);
$k=bin2hex(random_bytes(10));
$code=ask($a,$p.'/code',[],200,[],$k)['code'];
ask($a,$p.'/code',[],409,[],$k);
ok(!str_contains($db->one('SELECT response_json FROM kg_idempotency WHERE idem_key=?',[$k])['response_json'],$code));
ask($b,'shop-orders/check',compact('shop','code'),404);
ask($u,'shop-orders/check',['shop'=>'other','code'=>$code],404);
ask($u,'shop-orders/check',compact('shop','code'));
ok(ask($u,$p.'/used',compact('code'))['state']==='done');
ask($u,$p.'/used',compact('code'),404);
foreach(range(1,10) as $_)ask($a,'shop-orders/check',['code'=>'wrong'],404);
ask($a,'shop-orders/check',['code'=>'wrong'],429);
$at=(intdiv($db->nowMs(),3600000)+2)*3600000;$until=$at+3600000;
$slot=['shop'=>$shop,'at'=>$at,'unit'=>'hour','goods'=>'lesson','capacity'=>1];
ask($a,'shop-slots',$slot,404);
ask($u,'shop-slots',$slot);
$order=compact('shop','at','until')+['tip'=>0,'total'=>100,'channel'=>'visit','lines'=>[['goods'=>'lesson','name'=>'lesson','price'=>100,'qty'=>1]]];
ask($a,'shop-orders',['until'=>$until+3600000]+$order,409);
$res=race('slot',[$a,$b],'shop-orders',$order);
$status=array_column($res,0);sort($status);ok($status===[200,409]);
foreach($res as [$s,$r]) if($s===200) ask($u,'shop-orders/'.$r['id'].'/reject',[]);
$booking=ask($a,'shop-orders',$order);
ask($a,'shop-orders/'.$booking['id'].'/cancel',[]);
ok(ask($a,'shop-slots',null,200,['shop'=>$shop,'goods'=>'lesson','from'=>(string)$at,'to'=>(string)$until])['slots'][0]['left']===1);
$query=['month'=>str_replace('-','',substr(Db::kstDay($db->nowMs()),0,7)),'shop'=>$shop];
$report=ask($u,'shop-orders/summary',null,200,$query);
ok(count($report['daily'])===7&&$report['today']===200&&$report['tasks']['trip']===0);
ok(ask($b,'shop-orders/summary',null,200,$query)['today']===0);
$review=['stars'=>5,'text'=>'추천'];
ask($b,$p.'/review',$review,404);
ask($a,$p.'/review',['stars'=>6]+$review,422);
ask($a,$p.'/review',$review);
ask($a,$p.'/review',$review,409);
$rating=ask($b,'talk-shops',null,200,['ids'=>$shop])['shops'][0];
ok($rating['reviews']===1&&$rating['stars']==5);
ask($b,$p.'/review/remove',[],404);
ok(ask($b,'talk-shops',null,200,['ids'=>$shop])['shops'][0]['reviews']===1);
ask($a,$p.'/review/remove',[]);ask($a,$p.'/review/remove',[]);
$rating=ask($b,'talk-shops',null,200,['ids'=>$shop])['shops'][0];
ok($rating['reviews']===0&&$rating['stars']==0);
ask($b,'talk-shops',null,422,['ids'=>implode(',',array_fill(0,21,$shop))]);
$home=ask($a,'me/home');
ok($home['savedMonth']===300&&$home['openOrders']===0&&$home['points']===0);
ok(ask($b,'me/home')['savedMonth']===0);
$app->admin->user='tester';
$pass=bin2hex(random_bytes(16));
$app->admin->passHash=password_hash($pass,PASSWORD_DEFAULT);
$app->admin->secret=bin2hex(random_bytes(24));
$app->admin->totpSecret=strtr(strtoupper(bin2hex(random_bytes(12))),'0123456789','GHIJKLMNOP');
$headers=['x-kg-admin'=>'1'];
$adm=function($path,$body=null) use($app,&$headers){
    return $app->handle(new Request($body===null?'GET':'POST','/v1/admin/'.$path,$headers,$body===null?'':json_encode($body)));
};
ok($adm('home')[0]===401);
$policy=['points'=>20,'dailyLimit'=>1];
ok($adm('reward-policy',$policy)[0]===401);
[$s,,$h]=$adm('login',['user'=>'tester','password'=>$pass,'otp'=>Kkb\Services\Admin::totp($app->admin->totpSecret,intdiv(time(),30))]);
ok($s===200);
$headers['cookie']=explode(';',$h['Set-Cookie'])[0];
ok($adm('reward-policy',['points'=>101]+$policy)[0]===422);
ok($adm('reward-policy',$policy)[0]===200);
ok($adm('reward-policy')[1]['points']===20);
$ad=['id'=>ask($b,'ads')['ads'][0]['id']];
ask($b,'ads/view',$ad);
$db->run('UPDATE kg_ad_views SET started=started-6000 WHERE uid=?',[Auth::uuidFor($b)]);
$award=ask($b,'ads/confirm',$ad);
ok($award['awarded']===20&&$award['left']===0);
ok(count($adm('home')[1]['daily'])===7);
ok(isset($adm('coupon-issues')[1]['issues']));
ok($adm('reward-policy',['points'=>10,'dailyLimit'=>10])[0]===200);
$app->mall->adminsFile=tempnam(sys_get_temp_dir(),'review');
file_put_contents($app->mall->adminsFile,json_encode(['owner'=>'@test'.$u.':example.invalid','admins'=>['@test'.$a.':example.invalid'=>1]]));
register_shutdown_function(fn()=>unlink($app->mall->adminsFile));
$sid=bin2hex(random_bytes(8));
$db->run("INSERT INTO kg_mall_shops(id,owner_id,status,data) VALUES(?,?,'APPROVED',?)",[$sid,Auth::uuidFor($u),'{"name":"test"}']);
$campaign=['shop'=>$sid,'title'=>'test','url'=>'#/shop','keywords'=>[$sid],'cpc'=>20,'dailyLimit'=>100];
ask($a,'mall/review/campaigns',$campaign,403);
$c=ask($u,'mall/review/campaigns',$campaign)['campaigns'][0]['id'];
ask($u,"mall/review/campaigns/$c/enable",[]);
ask($u,"mall/review/campaigns/$c/disable",[]);
ok($db->one('SELECT state FROM kg_campaigns WHERE id=?',[$c])['state']==='paused');
$gift=ask($a,'shop-orders',['shop'=>$shop,'channel'=>'gift','tip'=>0,'gift'=>'@test'.$b.':example.invalid','total'=>100,'lines'=>$order['lines']]);
$gp='shop-orders/'.$gift['id'];
ask($u,$gp.'/accept',[]);
ask($a,$gp.'/code',[],404);
$c1=ask($b,$gp.'/code',[])['code'];
$c2=ask($b,$gp.'/code',[])['code'];
ask($u,$gp.'/used',['code'=>$c1],404);
$db->run('UPDATE kg_shop_orders SET qr_until=? WHERE id=?',[$db->nowMs(),$gift['id']]);
ask($u,$gp.'/used',['code'=>$c2],404);
ok(ask($b,'me/home')['giftsWaiting']===1);
$defaults=new App($db,new Auth(),new Kkb\Coupons\KgCouponClient($db,3),false,Config::defaults());
[, $features]=$defaults->handle(new Request('GET','/v1/features',[],''));
foreach(['shopdeals','slots','shopqr','shopdashboard','shopreviews','mehome','designadmin'] as $flag)
    ok($features[$flag]===false && isset(Kkb\Services\Admin::FEATURES['features.'.$flag]));
foreach(['sale'=>'visit','truck'=>'pickup','group'=>'pickup'] as $kind=>$channel){
    $spec=['kind'=>$kind,'stock'=>3,'perPerson'=>2,'title'=>'reject-'.$kind,'until'=>$db->nowMs()+90000]+$deal;
    $ref=ask($u,'shop-deals',$spec)['id'];
    $url="shop-deals/$ref";
    ask($a,$url.'/join',['qty'=>2]);
    ask($b,$url.'/join',['qty'=>1]);
    $request=['shop'=>$shop,'channel'=>$channel,'deal'=>$ref,'at'=>$db->nowMs()+600000,'total'=>1];
    if($kind==='group'){
        ask($a,'shop-orders',$request,409);
        ask($u,$url.'/close',[]);
    }
    $order=ask($a,'shop-orders',$request);
    ok($order['total']===400);
    if($kind!=='group') ask($a,$url.'/leave',[],409);
    $reject='shop-orders/'.$order['id'].'/reject';
    ask($a,$reject,[],409);
    ask($b,$reject,[],404);
    ok(ask($a,$url)['left']===0);
    if($kind==='sale'){
        // A mismatched link must roll back the preceding order UPDATE too.
        $db->run('UPDATE kg_deal_joins SET order_id=NULL WHERE order_id=?',[$order['id']]);
        ask($u,$reject,[],409);
        ok($db->one('SELECT state FROM kg_shop_orders WHERE id=?',[$order['id']])['state']==='placed');
        ok(ask($a,$url)['mine']===2);
        $db->run('UPDATE kg_deal_joins SET order_id=? WHERE deal=? AND uid=?',[$order['id'],$ref,Auth::uuidFor($a)]);
    }
    $key=bin2hex(random_bytes(12));
    foreach([1,2] as $_) ok(ask($u,$reject,[],200,[],$key)['state']==='rejected');
    ask($u,$reject,[],409);
    $v=ask($a,$url);
    ok($v['left']===2 && $v['mine']===0 && $v['joined']===1 && count($v['faces'])===1);
    ok(ask($b,$url)['mine']===1);
    if($kind==='group'){
        ok($v['state']==='closed' && $v['now']===200);
        ok(ask($b,'shop-orders',$request)['total']===200);
    }else{
        ok($v['now']===300);
        ok(ask($a,$url.'/join',['qty'=>2])['left']===0);
        ask($u,$reject,[],409);
        ok(ask($a,$url)['mine']===2);
    }
}
foreach(['sale'=>'visit','truck'=>'pickup','group'=>'pickup'] as $kind=>$channel){
    foreach([$a,$u] as $actor){
        $spec=['kind'=>$kind,'stock'=>3,'perPerson'=>2,'title'=>'cancel-'.$kind,'until'=>$db->nowMs()+90000]+$deal;
        $ref=ask($u,'shop-deals',$spec)['id'];
        $url="shop-deals/$ref";
        ask($a,$url.'/join',['qty'=>2]);
        ask($b,$url.'/join',['qty'=>1]);
        if($kind==='group')ask($u,$url.'/close',[]);
        $order=ask($a,'shop-orders',['shop'=>$shop,'channel'=>$channel,'deal'=>$ref,'at'=>$db->nowMs()+600000,'total'=>1]);
        $orderPath='shop-orders/'.$order['id'];
        if($actor===$u)ask($u,$orderPath.'/accept',[]);
        $key=bin2hex(random_bytes(12));
        foreach([1,2] as $_)ok(ask($actor,$orderPath.'/cancel',[],200,[],$key)['state']==='canceled');
        ask($actor,$orderPath.'/cancel',[],409);
        $v=ask($a,$url);
        ok($v['left']===2 && $v['mine']===0 && $v['joined']===1);
        ok(ask($b,$url)['mine']===1);
        if($kind==='group')ok($v['state']==='closed' && $v['now']===200);
    }
}
echo "Design $n passed\n";
