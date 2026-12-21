<?php
declare(strict_types=1);
require __DIR__.'/../src/autoload.php';
use Kkb\{Config,Db,Ledger};
use Kkb\Http\ApiError;
use Kkb\Services\Haggle;

$db=new Db(getenv('KG_DB_DSN'),getenv('KG_DB_USER'),getenv('KG_DB_PASS'));
$cfg=Config::defaults();
$id=6000000;
$now=$id*300000;
$game=new Haggle($db,$cfg,new Ledger($db,$cfg),function () use (&$now) { return $now; });
$a='00000000-0000-4000-8000-000000009700';
$b='00000000-0000-4000-8000-000000009701';
$n=0;
function verify(bool $ok): void {
    global $n;
    if (!$ok) throw new RuntimeException('Haggle assertion '.($n+1));
    $n++;
}
function errorIs(string $code,callable $fn): void {
    try { $fn(); } catch (ApiError $e) { verify($e->codeName===$code && $e->status===422); return; }
    throw new RuntimeException('Expected '.$code);
}
$aim=fn($uid,$target)=>$game->state($uid,'aim',compact('target'));
$fill=function(int $n) use ($aim) {
    for ($i=0;$i<$n;$i++) $aim(sprintf('00000000-0000-4000-8000-%012d',$i),12000);
};
$wide=fn()=>$game->state($a,'wide');
verify($game->state($a)['players']===0);
errorIs('HG_JOIN',$wide);
errorIs('HG_RANGE',fn()=>$aim($a,100));
verify($aim($a,35000)['phase']==='aim');
$now++;
$aim($b,35000); $fill(18);
$db->run('UPDATE kg_haggle SET prices=? WHERE id=?',['[36000,35000,34000]',$id]);
$now+=63000;
$state=$game->state($a);
verify($state['winner']['me'] && $state['price']===35000 && count($state['history'])===2);
verify(!$game->state($b)['winner']['me']);
errorIs('HG_DONE',$wide);
$now=($id+1)*300000;
$aim($a,15000); $fill(19);
verify($wide()['itemsLeft']===2);
errorIs('HG_USED',$wide);
$now+=63000;
errorIs('HG_LOW',fn()=>$aim($a,27900));
verify($aim($a,16000)['changed']);
errorIs('HG_CHANGED',fn()=>$aim($a,17000));
$now=($id+2)*300000;
$aim($a,20000); $fill(19);
verify($wide()['itemsLeft']===0);
$now+=63000;
errorIs('HG_NO_ITEM',fn()=>$aim($a,17000));
$now=($id+3)*300000;
$fill(18);
$aim($b,15000);
verify($game->state($b,'wide')['itemsLeft']===2);
$now+=60000;
$cancel=$game->state($a);
verify($cancel['cancelled'] && $cancel['players']===19 && $cancel['winner']===null && $cancel['phase']==='done');
errorIs('HG_DONE',fn()=>$aim($a,17000));
verify($game->state($b)['itemsLeft']===3);
verify($game->state($b)['itemsLeft']===3);
verify($game->state($a)['itemsLeft']===0);
$now=($id+4)*300000;
$aim($b,15000);
verify($game->state($b,'wide')['itemsLeft']===2);
$now+=300000;
verify($game->state($b)['itemsLeft']===3);
echo "Haggle: $n passed\n";
