<?php
declare(strict_types=1);
use Kkb\{Db, Config};
use Kkb\Services\ProfileNudge;
require __DIR__.'/../src/autoload.php';
$dsn=(string)getenv('KG_DB_DSN');
if (!preg_match('/^mysql:host=127\.0\.0\.1;port=\d+;dbname=kg_test_release;charset=utf8mb4$/D',$dsn)) exit(2);
$db=new Db($dsn,getenv('KG_DB_USER'),getenv('KG_DB_PASS'));
$uid=bin2hex(random_bytes(16));
$mx='@test:example.invalid';
$db->run('INSERT INTO kg_accounts(user_id) VALUES (?)',[$uid]);
$db->run('INSERT INTO kg_matrix_accounts VALUES (?,?,NOW())',[$mx,$uid]);
$db->run("UPDATE kg_app_config SET config_value=JSON_OBJECT('features',JSON_OBJECT('activity',1),'activity',JSON_OBJECT('points',30)) WHERE config_key='policy'");
if (!Config::load($db)->get('features.activity')) throw new Exception('fixture');
$s=new ProfileNudge($db,Config::load($db));
$n=0;
foreach (['07:59'=>0,'08:00'=>1,'08:01'=>1,'20:59'=>1,'21:00'=>1] as $at=>$expected) {
    $time=strtotime("2026-12-22 $at +0900");
    if ((ProfileNudge::window($time)!==null)!==($at>='08:00' && $at<'21:00')) throw new Exception('window');
    $send=function() use (&$n){++$n;};
    $s->process($uid,$mx,false,false,$send,fn()=>$time);
    if ($n!==($at==='08:00'?0:$expected)) throw new Exception('consent');
    $s->process($uid,$mx,false,true,$send,fn()=>$time);
    if ($n!==$expected) throw new Exception('once');
}
$clock=fn()=>strtotime('2026-12-23 20:59 +0900');
$s->process($uid,$mx,false,true,$send,$clock);
if ($n!==2 || $s->process($uid,'other',true,true,$send,$clock)!==0) throw new Exception('identity');
foreach ([30,0] as $want) if ($s->process($uid,$mx,true,false,$send,$clock)!==$want) throw new Exception('reward');
echo "ProfileNudge OK\n";
