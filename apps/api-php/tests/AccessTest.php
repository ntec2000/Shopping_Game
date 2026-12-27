<?php
require __DIR__.'/../src/autoload.php';
use Kkb\{Db,Config,App};
use Kkb\Http\{ApiError,Request};
use Kkb\Auth\DevHeaderAuth as Auth;
use Kkb\Services\{MallRules,RichContent};
if(!str_contains(getenv('KG_DB_DSN'),'dbname=kg_test')) exit(2);
$db=new Db(getenv('KG_DB_DSN'),getenv('KG_DB_USER'),getenv('KG_DB_PASS'));
function check9($b){if(!$b)throw new Exception('check failed');}
function bad9($code,$fn){try{$fn();}catch(ApiError $e){check9($e->status===$code);return;}throw new Exception('expected error');}

$cfg=Config::defaults();
$c=new Kkb\Coupons\KgCouponClient($db,3);
$app=new App($db,new Kkb\Auth\GuestCookieAuth($db,random_bytes(32),'https://test.invalid'),$c,false,$cfg);
$app->requireTalkLogin=true;
$app->admin->user=bin2hex(random_bytes(6));
$app->admin->passHash=password_hash(bin2hex(random_bytes(16)), PASSWORD_DEFAULT);
$app->admin->totpSecret=bin2hex(random_bytes(16));
$app->admin->secret=random_bytes(32);
function deny9($app,$m,$p,$expected=401){
    $res=$app->handle(new Request($m,$p,['origin'=>'https://test.invalid','x-kg-admin'=>'1','x-role'=>'owner','authorization'=>'Bearer test-user'],'{}'));
    if($res[0]!==$expected)throw new Exception("$m $p status ".$res[0]);
}
preg_match_all("~\\[\\s*'(GET|POST)',\\s*['\"]#\\^(/v1/[^#]+)~",file_get_contents(__DIR__.'/../src/App.php'),$routes,PREG_SET_ORDER);
check9(count($routes)>60);
foreach($routes as [, $m,$r]){
    $path=preg_replace_callback('~\(([^)]+)\)~',fn($x)=>str_contains($x[1],'32')?str_repeat('a',32):'1',rtrim($r,'$'));
    deny9($app,$m,$path);
}
preg_match_all('~/v1/admin/[a-z0-9/-]+~',file_get_contents(__DIR__.'/../src/Services/Admin.php'),$found);
$admin=array_diff(array_unique($found[0]),['/v1/admin/login']);
check9(count($admin)>5);
foreach($admin as $path)foreach(['GET','POST'] as $m) deny9($app,$m,$path);
$app=new App($db,new Auth(),$c,false,$cfg);
$uid='dev-'.random_int(10000000,99999999);
$req=new Request('POST','/v1/posts',['authorization'=>'Bearer '.$uid,'idempotency-key'=>bin2hex(random_bytes(12))],
    '{"paragraphs":[{"kind":"quote","runs":[{"text":"ok"}]}]}');
$r=$app->handle($req);
if($r[0]!==200)throw new Exception('post '.json_encode($r));
check9($app->handle($req)[1]===$r[1]);
$path='/v1/posts/'.$r[1]['id'].'/remove';
$other=new Request('POST',$path,['authorization'=>'Bearer dev-123','idempotency-key'=>bin2hex(random_bytes(12))],'{}');
check9($app->handle($other)[0]===404);
for($i=0;$i<=2*$cfg->get('rateLimitPerMinute')+2;$i++)if($app->handle($req)[0]===429)break;
check9($app->handle($req)[0]===429);
echo 'Access OK routes '.count($routes).' admin prefixes '.count($admin)."\n";
