<?php
declare(strict_types=1);
use Kkb\{Config,Db};
use Kkb\Services\ProfileNudge;
if (PHP_SAPI !== 'cli' || getenv('KG_PROFILE_NUDGE') !== '1') exit(2);
require __DIR__.'/../src/autoload.php';
require getenv('KG_TALK_API_DIR').'/PushGate.php';
$cfg = require getenv('KG_TALK_CONFIG');
$token = getenv('KG_NUDGE_READ_TOKEN');
if (!$token || !LocalHttp::localUrl($cfg['synapse']) || empty($cfg['push']['url'])) exit(2);
$db = new Db(getenv('KG_DB_DSN'),getenv('KG_DB_USER'),getenv('KG_DB_PASS'));
$service = new ProfileNudge($db,Config::load($db));
$push = new Push($cfg);
$base = rtrim($cfg['synapse'],'/');
$after = '';
$errors = 0;
do {
    $rows = $db->all('SELECT m.* FROM kg_matrix_accounts m JOIN kg_accounts a USING(user_id)
        LEFT JOIN kg_profile_nudge n USING(user_id) WHERE m.user_id>? AND a.token_version>0
        AND COALESCE(n.rewarded,0)=0 ORDER BY m.user_id LIMIT 100',[$after]);
    foreach ($rows as $row) {
        $after = $row['user_id'];
        $mx = $row['matrix_user_id'];
        $url = $base.'/_synapse/admin/v1/users/'.rawurlencode($mx).'/pushers';
        [$status,$profile] = LocalHttp::request('GET',$base.'/_matrix/client/v3/profile/'.rawurlencode($mx),$token);
        if ($status !== 200 || !is_array($profile)) { ++$errors; continue; }
        $photo = preg_match('~^mxc://[^/\s]+/[^/\s]+$~D',(string)($profile['avatar_url']??'')) === 1;
        $device = null;
        if (!$photo && ProfileNudge::window(time())) {
            [$status,$list] = LocalHttp::request('GET',$url,$token);
            if ($status !== 200 || !is_array($list['pushers']??null)) { ++$errors; continue; }
            foreach ($list['pushers'] as $d) {
                if (($d['app_id']??null)===Push::APP && ($d['kind']??null)==='http'
                    && ($d['enabled']??true)===true && ($d['data']['url']??null)===$cfg['push']['url']) {
                    $device=$d;
                    break;
                }
            }
        }
        $service->process($after,$mx,$photo,$device!==null,function () use ($push,$device,&$errors) {
            $device['data']['text']='프로필 사진을 등록해 보세요.';
            [$status,$body]=$push->notify('POST',json_encode(['notification'=>[
                'devices'=>[$device],'room_id'=>'','event_id'=>'profile-nudge'
            ]],JSON_THROW_ON_ERROR));
            if ($status!==200 || !empty($body['rejected'])) ++$errors;
        },'time');
    }
} while (count($rows)===100);
echo "errors=$errors\n";
exit($errors ? 1 : 0);
