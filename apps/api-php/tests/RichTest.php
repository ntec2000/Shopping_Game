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
// 새 꾸밈: 취소선·첨자, 제목·코드·표 문단, 줄 간격·모양·첫 글자. 틀린 값과 표 아닌 칸·꺾쇠는 거절
$more=[['kind'=>'h','align'=>'left','lh'=>2,'drop'=>true,'runs'=>[['text'=>'제목','strike'=>true,'script'=>'sup']]],['kind'=>'hr','align'=>'center','deco'=>3,'runs'=>[['text'=>'⸻']]],
 ['kind'=>'table','align'=>'left','rows'=>[['가','나'],['1','2']],'runs'=>[['text'=>'가 | 나']]],['kind'=>'code','align'=>'left','runs'=>[['text'=>'a = 1']]]];
check9(RichContent::clean($more)==$more); check9(MallRules::page([['t'=>'rich','paragraphs'=>$more]])[0]['paragraphs']==$more);
foreach([['kind'=>'p','lh'=>4],['kind'=>'p','drop'=>1],['kind'=>'p','rows'=>[['x']]],['kind'=>'table','rows'=>[['<b>']]],['kind'=>'div']] as $bp) bad9(422,fn()=>RichContent::clean([$bp+['align'=>'left','runs'=>[['text'=>'x']]]]));
bad9(422,fn()=>RichContent::clean($p(['script'=>'mid'])));
$card=[['kind'=>'card','align'=>'left','card'=>['t'=>'shop','id'=>'cafe-1','name'=>'골목 카페'],'runs'=>[['text'=>'매장: 골목 카페']]]];
check9(RichContent::clean($card)==$card); check9(MallRules::page([['t'=>'rich','paragraphs'=>$card]])[0]['paragraphs']==$card);
foreach([['t'=>'url','id'=>'a','name'=>'a'],['t'=>'shop','id'=>'../x','name'=>'a'],['t'=>'shop','id'=>'a','name'=>'<b>'],['t'=>'shop','id'=>'a','name'=>'a','href'=>'javascript:x']] as $bc) bad9(422,fn()=>RichContent::clean([['kind'=>'card','align'=>'left','card'=>$bc,'runs'=>[['text'=>'x']]]]));
bad9(422,fn()=>RichContent::clean([['kind'=>'p','align'=>'left','card'=>['t'=>'shop','id'=>'a','name'=>'a'],'runs'=>[['text'=>'x']]]]));
check9(MallRules::page([['t'=>'rich','paragraphs'=>[['kind'=>'card','align'=>'left','card'=>['t'=>'url','id'=>'a','name'=>'a'],'runs'=>[['text'=>'x']]]]]])[0]['paragraphs']===[]);
$s=new RichContent($db);
$o=$s->create('a',['paragraphs'=>$sample]);
check9($s->read($o['id'])==$o);
bad9(404,fn()=>$s->remove('b',$o['id']));
$s->remove('a',$o['id']);bad9(404,fn()=>$s->read($o['id']));
echo "Rich OK\n";
