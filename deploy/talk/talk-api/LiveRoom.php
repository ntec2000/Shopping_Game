<?php
declare(strict_types=1);
require_once __DIR__.'/LocalHttp.php';

final class Live
{
    public function __construct(private array $cfg, private $http=[LocalHttp::class,'request']) {}
    private function check(bool $ok,int $code=403): void
    {
        if (!$ok) throw new RuntimeException('LIVE_'.$code,$code);
    }

    private function jwt(string $sub,array $video,int $now): string
    {
        $enc=fn($v)=>rtrim(strtr(base64_encode($v),'+/','-_'),'=');
        $claims=compact('sub','video')+['iss'=>$this->cfg['live']['key'],'nbf'=>$now-5,'exp'=>$now+600,'jti'=>bin2hex(random_bytes(16))];
        $data=$enc('{"alg":"HS256","typ":"JWT"}').'.'.$enc(json_encode($claims,JSON_THROW_ON_ERROR));
        return $data.'.'.$enc(hash_hmac('sha256',$data,$this->cfg['live']['secret'],true));
    }

    private function rpc(string $method,string $room,int $now,array $args=[]): array
    {
        $token=$this->jwt('moderator',['roomAdmin'=>true,'roomCreate'=>true,'room'=>$room],$now);
        [$s,$data]=($this->http)('POST','http://127.0.0.1:7880/twirp/livekit.RoomService/'.$method,$token,['room'=>$room]+$args);
        if ($s===404 && $method!=='GetParticipant') return [];
        $this->check($s===200 && is_array($data),502);
        return $data;
    }

    public function handle(string $method,array $headers,string $body,string $ip,int $now): array
    {
        try {
            $this->check($method==='POST',405);
            $this->check(!empty($headers['origin']) && $headers['origin']===$this->cfg['origin']);
            $dir=$this->cfg['dir']; $base=$this->cfg['synapse'];
            $this->check(LocalHttp::localUrl($base),503);
            $this->check(preg_match('/^Bearer ([!-~]{10,512})$/D',$headers['authorization']??'',$m)===1,401);
            $this->check(LocalHttp::perMinute("$dir/rate",'live:'.$ip,120,$now),429);
            $api=rtrim($base,'/').'/_matrix/client/v3';
            [$code,$who]=($this->http)('GET',$api.'/account/whoami',$m[1],null);
            $me=$who['user_id']??null;
            $this->check($code===200 && is_string($me) && str_starts_with($me,'@'),401);
            $q=strlen($body)<=6000 ? json_decode($body,true) : null;
            $action=$q['action']??null; $c=$this->cfg['live']??[];
            $on=!empty($c['key']) && strlen($c['secret']??'')>=32 && str_starts_with($c['url']??'','wss://');
            if ($action==='info') return [200,['on'=>$on,'max'=>50]];
            $this->check($on,503);
            $result=['ok'=>true];
            LocalHttp::store($dir,'live',[],function($all) use ($api,$me,$m,$now,$action,$q,$c,&$result) {
                $start=$action==='start';
                $id=$start ? bin2hex(random_bytes(16)) : ($q['live']??'');
                $this->check(is_string($id) && ($start || isset($all[$id])),404);
                $room=$start ? ($q['room']??'') : $all[$id]['room'];
                $this->check(is_string($room) && preg_match('~^![^/\s:]{1,250}(:[^/\s]+)?$~D',$room)===1,400);
                [$status,$state]=($this->http)('GET',$api.'/rooms/'.rawurlencode($room).'/state',$m[1],null);
                $this->check($status===200 && is_array($state));
                $members=[]; $power=[]; $creator=null;
                foreach ($state as $e) {
                    $k=$e['state_key']??'';
                    if ($k!=='' && $e['type']!=='m.room.member') continue;
                    $this->check($e['type']!=='m.room.encryption');
                    if ($e['type']==='m.room.create') $creator=$e['sender']??null;
                    if ($e['type']==='m.room.member' && ($e['content']['membership']??'')==='join') $members[$k]=true;
                    if ($e['type']==='m.room.power_levels') $power=$e['content'];
                }
                $this->check(isset($members[$me]));
                $admin=fn($u)=>($power['users'][$u]??$power['users_default']??($creator===$u?100:0))>=50;
                if ($start) {
                    $kind=$q['kind']??'';
                    $this->check(in_array($kind,['meeting','seminar','broadcast'],true),400);
                    $this->check($kind==='meeting'||$admin($me));
                    foreach ($all as $live) $this->check($live['room']!==$room,409);
                    $all[$id]=compact('room','kind')+['host'=>$me,'wait'=>($q['wait']??false)===true,'locked'=>false,'people'=>[]];
                    $result=['live'=>$id];
                    return $all;
                }
                $live=&$all[$id]; $people=&$live['people'];
                $host=fn($u)=>$u===$live['host'] || $admin($u);
                $this->check(empty($people[$me]['banned']));
                if ($action==='join') {
                    $this->check(!$live['locked'] || $host($me) || !empty($people[$me]['admitted']));
                    $p=&$people[$me];
                    $waiting=$live['wait'] && !$host($me) && empty($p['admitted']);
                    $role=$host($me)?'host':($p['role']??($live['kind']==='meeting'?'speaker':'viewer'));
                    $p['admitted']=!$waiting;
                    $sources=$role==='viewer'?[]:['camera','microphone'];
                    if (!empty($p['share'])) array_push($sources,'screen_share','screen_share_audio');
                    $grant=['roomJoin'=>true,'room'=>$id,'canSubscribe'=>true,'canPublish'=>(bool)$sources,
                        'canPublishSources'=>$sources,'canPublishData'=>false,'canUpdateOwnMetadata'=>true];
                    $token=$waiting?'':$this->jwt($me,$grant,$now);
                    $p['hash']=hash('sha256',$token);
                    $result=compact('token','role','waiting')+['url'=>$c['url']];
                    return $all;
                }
                $this->check($host($me));
                if ($action==='end') {
                    $this->rpc('DeleteRoom',$id,$now);
                    unset($all[$id]);
                } elseif ($action==='lock') {
                    $this->check(is_bool($q['enabled']??null),400);
                    $live['locked']=$q['enabled'];
                } elseif ($action==='list') {
                    $rows=$this->rpc('ListParticipants',$id,$now);
                    $result=['waiting'=>[],'participants'=>[]];
                    foreach ($people as $u=>$p) if (isset($members[$u]) && empty($p['banned']) && !$p['admitted']) $result['waiting'][]=$u;
                    foreach ($rows['participants']??[] as $row) {
                        $u=$row['identity'];
                        if (!isset($members[$u]) || !empty($people[$u]['banned'])) {
                            $this->rpc('RemoveParticipant',$id,$now,['identity'=>$u]);
                            unset($people[$u]['hash']);
                        } else $result['participants'][]=$u;
                    }
                } else {
                    $u=$q['user']??'';
                    $this->check(is_string($u) && isset($people[$u]) && !$host($u));
                    $p=&$people[$u]; $arg=['identity'=>$u];
                    if ($action==='mute') {
                        $row=$this->rpc('GetParticipant',$id,$now,$arg);
                        foreach ($row['tracks']??[] as $track) if (($track['source']??'')==='MICROPHONE')
                            $this->rpc('MutePublishedTrack',$id,$now,$arg+['track_sid'=>$track['sid'],'muted'=>true]);
                    } elseif ($action==='admit' && empty($p['banned'])) $p['admitted']=true;
                    else {
                        if ($action==='kick') $p['banned']=true;
                        elseif ($action==='role' && in_array($q['role']??'', ['speaker','viewer'],true)) $p['role']=$q['role'];
                        elseif ($action==='share' && is_bool($q['enabled']??null)) $p['share']=$q['enabled'];
                        else throw new RuntimeException('ACTION',400);
                        unset($p['hash']);
                        $this->rpc('RemoveParticipant',$id,$now,$arg);
                    }
                }
                return $all;
            });
            return [200,$result];
        } catch (Throwable $e) {
            $status=in_array($e->getCode(),[400,401,403,404,405,409,429,502],true)?$e->getCode():503;
            return [$status,['code'=>'LIVE_'.$status]];
        }
    }
}
