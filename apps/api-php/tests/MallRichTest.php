<?php
declare(strict_types=1);
require __DIR__.'/../src/autoload.php';
use Kkb\Services\MallRules;
$n=0;
$check=function(bool $ok)use(&$n){ ++$n; if(!$ok) throw new RuntimeException('꾸민 글 검사 실패: '.$n); };
$page=MallRules::page([
 ['t'=>'rich','paragraphs'=>[['align'=>'center','kind'=>'ul','runs'=>[
  ['text'=>'시험','bold'=>true,'italic'=>true,'underline'=>true,'size'=>22,'color'=>'#123aBc','highlight'=>'#ffffff','link'=>'https://example.com/','onclick'=>'x'],
  ['text'=>'안전','bold'=>'true','size'=>99,'color'=>'red','link'=>'javascript:alert(1)'],
 ]]]],
 ['t'=>'discount','text'=>str_repeat('가',201)],
]);
$check(count($page)===2 && $page[0]['paragraphs'][0]['align']==='center');
$r=$page[0]['paragraphs'][0]['runs'];
$check($r[0]['bold'] && $r[0]['size']===22 && !isset($r[0]['onclick']));
$check($r[1]===['text'=>'안전']);
$check(mb_strlen($page[1]['text'])===200);
$p=MallRules::page([['t'=>'rich','paragraphs'=>[['runs'=>[['text'=>str_repeat('가',19999)],['text'=>'나다라']]]]]]);
$check(mb_strlen($p[0]['paragraphs'][0]['runs'][1]['text'])===1);
$check(MallRules::page([['t'=>'rich','paragraphs'=>[null,7,['runs'=>'bad']]]])[0]['paragraphs']===[]);
$p=MallRules::page([['t'=>'rich','paragraphs'=>array_fill(0,101,['runs'=>[['text'=>'가']]])]]);
$check(count($p[0]['paragraphs'])===100);
echo "꾸민 글: {$n}개 통과\n";
