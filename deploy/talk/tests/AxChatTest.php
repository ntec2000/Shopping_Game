<?php
declare(strict_types=1);
require __DIR__.'/../talk-api/AiHandler.php';
require __DIR__.'/../talk-api/AxChat.php';
$n=0;
function ok(bool $pass): void {
    global $n;
    ++$n;
    if (!$pass) throw new RuntimeException("실패 $n");
}
function chat(string $text): array {
    return ['kind'=>'chat','messages'=>[['role'=>'user','text'=>$text]]];
}
$parts=[];
$emit=static function($s) use (&$parts) { $parts[]=$s; };
$fake=static function(array $p,int $t,callable $send) use (&$parts) {
    ok($p['stream'] && $p['model']===AxChat::MODEL && $p['options']['num_predict']===96);
    $line=json_encode(['message'=>['content'=>'안녕'],'done'=>false],JSON_UNESCAPED_UNICODE)."\n";
    foreach (str_split($line,1) as $byte) $send($byte);
    ok($parts===['안녕']);
    $send('{"message":{"content":"하세요"},"done":false}'."\n".'{"message":{"content":""},"done":true}');
};
ok(AxChat::answer(chat('인사해 줘'),5,$emit,$fake)==='안녕하세요');
ok($parts===['안녕','하세요']);
$fail=static function(){throw new LogicException('규칙은 외부 호출 금지');};
ok(str_contains(AxChat::answer(chat('포인트 현금 전환'),3,null,$fail),'없어요'));
ok(!str_contains(AxChat::answer(chat('친구 추가'),3,null,$fail),'포인트'));
ok(str_contains(AxChat::answer(chat('오늘은 500점이야?'),3,null,$fail),'알 수 없어요'));
ok(str_contains(AxChat::answer(chat('내 주문이 언제 와?'),3,null,$fail),'내 주문'));
ok(!str_contains(AxChat::answer(chat('안녕'),5,null,fn($p,$t,$send)=>$send('{"message":{"content":"500점"},"done":true}')),'500'));
foreach (['{','{"message":{"content":"일부"},"done":false}', '{"error":"bad"}'] as $bad) {
    try { AxChat::answer(chat('안녕'),5,null,fn($p,$t,$send)=>$send($bad)); $caught=false; }
    catch (RuntimeException|JsonException $e) { $caught=true; }
    ok($caught);
}
$dir=sys_get_temp_dir().'/ax-'.bin2hex(random_bytes(8));
$cfg=['origin'=>'https://example.test','serverName'=>'example.test','synapse'=>'http://127.0.0.1:8008',
      'ai'=>['url'=>AxChat::URL,'model'=>AxChat::MODEL,'dir'=>$dir,'perMinute'=>1,'perDay'=>2,'localAx'=>true]];
$headers=['origin'=>$cfg['origin'],'authorization'=>'Bearer '.bin2hex(random_bytes(20))];
$who=fn()=>[200,['user_id'=>'@a:example.test']];
$clock=1800000000;
$run=static function($c,$h) use ($who,&$clock,$emit) {
    return (new Ai($c,$who,fn()=>$clock))->handle('POST',$h,json_encode(chat('포인트 현금 secret-marker')),'',$emit);
};
try {
    ok($run($cfg,[]) [0]===403);
    ok($run($cfg,['origin'=>$cfg['origin']])[0]===401);
    $other=$cfg; $other['ai']['url']='http://localhost:11434/api/chat';
    ok($run($other,$headers)[0]===503);
    $other=$cfg; $other['ai']['model']='other';
    ok($run($other,$headers)[0]===503);
    $lock=fopen("$dir/ai.lock",'c+');flock($lock,LOCK_EX);
    ok($run($cfg,$headers)[1]['code']==='AI_BUSY');
    fclose($lock);
    ok($run($cfg,$headers)[0]===200);
    ok($run($cfg,$headers)[0]===429);
    $clock+=61;ok($run($cfg,$headers)[0]===200);
    $clock+=61;ok($run($cfg,$headers)[0]===429);
    foreach (glob("$dir/*.json") as $file) ok(!str_contains(file_get_contents($file),'secret-marker'));
} finally {
    foreach (glob("$dir/ip/*") as $file) unlink($file);
    rmdir("$dir/ip");
    foreach (glob("$dir/*") as $file) unlink($file);
    rmdir($dir);
}
echo "AxChat: $n passed\n";
