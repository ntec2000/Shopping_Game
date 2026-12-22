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

if(!preg_match('/^kg_test(?:_[a-z0-9_]+)?$/D',$db->pdo->query('SELECT DATABASE()')->fetchColumn()))exit(2);
$cfg=Config::defaults();
$mall=new Kkb\Services\Mall($db,$cfg,new Kkb\Services\Stores($db,$cfg));
$db->pdo->beginTransaction();
try{
    $shop=bin2hex(random_bytes(8));
    $db->run("INSERT INTO kg_mall_shops(id,owner_id,status,data) VALUES (?,?,'APPROVED','{}')",[$shop,Auth::uuidFor(853002)]);
    foreach(range(0,19) as $i){
        $a=[];$b=[];
        for($j=0;$j<100;$j++){
            $n=$i*100+$j;
            $name=($n<10?'test%_!':'sample').sprintf('%04d',$n);
            array_push($a,bin2hex(random_bytes(10)),$shop,json_encode(['name'=>$name]));
            array_push($b,"@bench$n:test.invalid",Auth::uuidFor(855000+$n));
        }
        $db->run("INSERT INTO kg_mall_items(id,shop_id,status,page,data) VALUES ".implode(',',array_fill(0,100,"(?,?,'open','[]',?)")),$a);
        $db->run("INSERT INTO kg_matrix_accounts(matrix_user_id,user_id) VALUES ".implode(',',array_fill(0,100,"(?,?)")),$b);
    }
    $expected=array_map(fn($n)=>sprintf('test%%_!%04d',$n),range(0,9));
    $request=fn($i)=>$mall->suggest(Auth::uuidFor(855000+$i),['q'=>'TeST%_!'])['rows'];
    check9($request(0)===$expected);
    foreach([300,700,1500] as $n){
        $samples=[];
        for($i=0;$i<$n;$i++){
            $start=hrtime(true);
            check9($request($i)===$expected);
            $samples[]=(hrtime(true)-$start)/1e6;
        }
        sort($samples);
        printf("%d users %.2f ms total, p50 %.2f p95 %.2f\n",$n,array_sum($samples),$samples[$n/2-1],$samples[$n*95/100-1]);
    }
}finally{$db->pdo->rollBack();}
