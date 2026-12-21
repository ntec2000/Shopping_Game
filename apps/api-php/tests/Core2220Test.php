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
    ['features'=>['shopmall'=>1,'pay'=>1,'membership'=>1,'adcpc'=>1,'liveauction'=>1]]));
$app=new App($db,new Auth(),new Kkb\Coupons\KgCouponClient($db,3),false,$cfg);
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
echo "Core2220 $n passed\n";
