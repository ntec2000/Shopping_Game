<?php
require __DIR__.'/../talk-api/LiveRoom.php';
$dir=sys_get_temp_dir().'/testlive'.bin2hex(random_bytes(6));
$cfg=['dir'=>$dir,'origin'=>'test','synapse'=>'http://127.0.0.1','live'=>['url'=>'wss://example.invalid','key'=>'test','secret'=>bin2hex(random_bytes(32))]];
$joined=true; $encrypted=false; $called=[];
$live=new Live($cfg,function($method,$url,$token,$data)use(&$joined,&$encrypted,&$called){
    if ($method==='POST') { $called[]=basename($url); return [200,[]]; }
    if (str_ends_with($url,'whoami')) return [200,['user_id'=>'@'.$token]];
    $events=[['type'=>'m.room.power_levels','content'=>['users'=>['@hostmember'=>50]]]];
    if($joined) $events[]=['type'=>'m.room.member','state_key'=>'@'.$token,'content'=>['membership'=>'join']];
    if($encrypted) $events[]=['type'=>'m.room.encryption'];
    return [200,$events];
});
$n=0;$id='';
$ask=function($action,$code=200,$host=false,$extra=[])use(&$id,$live,&$n){
    [$s,$r]=$live->handle('POST',['origin'=>'test','authorization'=>'Bearer '.($host?'hostmember':'viewmember')],json_encode($extra+['action'=>$action,'live'=>$id,'room'=>'!r:test','kind'=>'broadcast','wait'=>true]),'test',time());
    if ($s!==$code) throw new Exception("$action $s ".json_encode($r));
    ++$n;return $r;
};
$ask('start',403);$encrypted=true;$ask('start',403,true);$encrypted=false;
$id=$ask('start',200,true)['live'];$ask('start',409,true);
$joined=false;$ask('join',403);$joined=true;
if (!$ask('join')['waiting']) throw new Exception();
$t=['user'=>'@viewmember'];
$ask('kick',403,false,$t);$ask('admit',200,true,$t);
$r=$ask('join',200,false,['role'=>'host']);
$v=json_decode(base64_decode(strtr(explode('.',$r['token'])[1],'-_','+/')),true)['video'];
if ($r['role']!=='viewer'||$v['canPublish']||$v['canPublishData']) throw new Exception();
$ask('kick',200,true,$t);$ask('join',403);$ask('end',200,true);$ask('join',404);
if ($called!==['RemoveParticipant','DeleteRoom']) throw new Exception();
echo "Live $n passed\n";
