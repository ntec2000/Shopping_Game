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
$p=fn($r)=>[['kind'=>'quote','align'=>'center','runs'=>[$r+['text'=>'글']]]];
$sample=$p(['bold'=>true,'size'=>24,'italic'=>true,'underline'=>true,'color'=>'#FFFFFF','highlight'=>'#123456','link'=>'https://example.invalid']);
check9(MallRules::page([['t'=>'rich','paragraphs'=>$sample]])[0]['paragraphs']==$sample);
foreach([['text'=>'<script>bad</script>'],['onclick'=>'bad'],['link'=>'javascript:bad'],['link'=>'data:text/html,bad'],['size'=>49],['color'=>'url(x)'],['style'=>'bad']] as $bad)
 bad9(422,fn()=>RichContent::clean($p($bad)));
$s=new RichContent($db);
$o=$s->create('a',['paragraphs'=>$sample]);
check9($s->read($o['id'])==$o);
bad9(404,fn()=>$s->remove('b',$o['id']));
$s->remove('a',$o['id']);bad9(404,fn()=>$s->read($o['id']));
echo "Rich OK\n";
