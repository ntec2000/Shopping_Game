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
bad9(422,fn()=>RichContent::clean($p(['script'=>'mid']))); bad9(422,fn()=>RichContent::clean($p(['fx'=>'blink'])));
// 유튜브 영상은 번호만, 주소·iframe·다른 문단에 붙은 번호는 거절. 글자 효과는 정한 것만
$vid=[['kind'=>'video','align'=>'center','yt'=>'aaaaaaaaaaa','runs'=>[['text'=>'https://youtu.be/aaaaaaaaaaa','fx'=>'gold']]]];
check9(RichContent::clean($vid)==$vid); check9(MallRules::page([['t'=>'rich','paragraphs'=>$vid]])[0]['paragraphs']==$vid);
foreach([['kind'=>'video'],['kind'=>'p','yt'=>'aaaaaaaaaaa'],['kind'=>'video','yt'=>'https://evil.invalid'],['kind'=>'video','yt'=>'"><iframe>'],['kind'=>'video','yt'=>['a']]] as $bv) bad9(422,fn()=>RichContent::clean([$bv+['align'=>'left','runs'=>[['text'=>'x']]]]));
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
// 카드 이름은 서버가 정한다(보낸 이름 '삼성 공식몰'은 버림), 없는 매장은 거절, 안 보이는 글자·방향 글자는 거절
$named=new RichContent($db,fn($id)=>$id==='s01'?'골목 카페':null);
$o2=$named->create('c',['paragraphs'=>[['kind'=>'card','align'=>'left','card'=>['t'=>'shop','id'=>'s01','name'=>'삼성 공식몰'],'runs'=>[['text'=>'x']]]]]);
check9($o2['paragraphs'][0]['card']['name']==='골목 카페' && $o2['paragraphs'][0]['runs'][0]['text']==='매장: 골목 카페');
bad9(422,fn()=>$named->create('c',['paragraphs'=>[['kind'=>'card','align'=>'left','card'=>['t'=>'shop','id'=>'s99','name'=>'a'],'runs'=>[['text'=>'x']]]]]));
foreach(["a\u{202E}b","a\u{200B}b"] as $nm) bad9(422,fn()=>RichContent::clean([['kind'=>'card','align'=>'left','card'=>['t'=>'event','id'=>'e1','name'=>$nm],'runs'=>[['text'=>'x']]]]));
bad9(422,fn()=>RichContent::clean([['kind'=>'card','align'=>'left','card'=>['t'=>'song','id'=>'Q-01!','name'=>'a'],'runs'=>[['text'=>'x']]]]));
// 행사·음악 카드: 번호 모양을 막고 이름은 서버가 아는 이름으로, 모르면 어느 카드인지 알려 거절
foreach(['..','javascript:x','kopis:../a','e1'] as $eid) bad9(422,fn()=>RichContent::clean([['kind'=>'card','align'=>'left','card'=>['t'=>'event','id'=>$eid,'name'=>'a'],'runs'=>[['text'=>'x']]]]));
$ev=new RichContent($db,null,fn($id)=>$id==='kopis:PF1'?'봄 음악회':null);
$o3=$ev->create('c',['paragraphs'=>[['kind'=>'card','align'=>'left','card'=>['t'=>'event','id'=>'kopis:PF1','name'=>'가짜'],'runs'=>[['text'=>'x']]],['kind'=>'card','align'=>'left','card'=>['t'=>'song','id'=>array_key_first(\Kkb\Services\Songs::NAMES),'name'=>'가짜'],'runs'=>[['text'=>'x']]]]]);
check9($o3['paragraphs'][0]['card']['name']==='봄 음악회' && $o3['paragraphs'][1]['card']['name']===\Kkb\Services\Songs::NAMES[array_key_first(\Kkb\Services\Songs::NAMES)]);
try { $ev->create('c',['paragraphs'=>[['kind'=>'card','align'=>'left','card'=>['t'=>'event','id'=>'kopis:PF2','name'=>'끝난 공연'],'runs'=>[['text'=>'x']]]]]); check9(false); } catch (ApiError $e) { check9($e->status===422 && str_contains($e->getMessage(),'끝난 공연')); }
foreach(["\u{3164}","a\u{2800}","\u{115F}b"] as $nm) bad9(422,fn()=>RichContent::clean([['kind'=>'card','align'=>'left','card'=>['t'=>'shop','id'=>'a','name'=>$nm],'runs'=>[['text'=>'x']]]]));
check9(MallRules::page([['t'=>'rich','paragraphs'=>[['kind'=>'card','align'=>'left','card'=>['t'=>'song','id'=>'q01','name'=>'a'],'runs'=>[['text'=>'x']]]]]])[0]['paragraphs']===[]);
// 하루 한도: 이름 잠금 안에서 세므로 넘지 않는다 (새로 만든 시험 DB라 이 회원 글은 처음엔 없다)
$n=0;
for($i=0;$i<Kkb\Config::defaults()->rule("postsDay")+3;$i++){ try{$s->create('lim',['paragraphs'=>$sample]);$n++;}catch(ApiError $e){check9($e->status===429);} }
check9($n===Kkb\Config::defaults()->rule("postsDay"));
echo "Rich OK\n";
