<?php
declare(strict_types=1);
require __DIR__ . '/../src/autoload.php';

use Kkb\{App, Config, Db, Ledger};
use Kkb\Auth\GuestCookieAuth;
use Kkb\Coupons\KgCouponClient;
use Kkb\Http\{ApiError, Request};
use Kkb\Services\{Activity, Admin, TodayPoints};

function todayConfig(array $overrides = []): Config {
    $cfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
    (new ReflectionProperty(Config::class, 'values'))->setValue($cfg, array_replace_recursive(Config::DEFAULTS, ['features'=>['activity'=>1]], $overrides));
    return $cfg;
}
function testDb(): Db {
    $dsn = (string)getenv('KG_ACTIVITY_TEST_DSN');
    if (getenv('KG_ACTIVITY_TEST_ALLOW_DB') !== '1' || !preg_match('/(?:^|;)dbname=kg_test_[a-z0-9_]+(?:;|$)/i', $dsn)) {
        throw new RuntimeException('명시적으로 허용한 kg_test_ 일회용 DB가 필요합니다.');
    }
    return new Db($dsn, (string)getenv('KG_ACTIVITY_TEST_USER'), (string)getenv('KG_ACTIVITY_TEST_PASS'));
}
if (($argv[1] ?? '') === '--race') {
    echo json_encode((new TodayPoints(testDb(), todayConfig()))->today(), JSON_THROW_ON_ERROR);
    exit;
}
$pass=0; $fail=0;
$check=function(bool $ok,string $name) use (&$pass,&$fail): void {
    if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; }
};
$reject=function(callable $fn, int $status=422) use ($check): void {
    try { $fn(); $check(false,'잘못된 요청 거부'); }
    catch (ApiError $e) { $check($e->status===$status,'잘못된 요청 상태'); }
};
$catalog=TodayPoints::catalog();
$check(count($catalog)===58 && count(array_unique(array_column($catalog,'id')))===58,'58개 고유 아이디');
$check($catalog===json_decode(file_get_contents(__DIR__.'/../../../docs/today-points-ids.json'),true),'약속된 이름·아이디 일치');
foreach (TodayPoints::CASINO as $id) $check(!in_array('game:'.$id,array_column($catalog,'id'),true),'카지노 목록 제외');
$check(TodayPoints::nextDay('2028-02-28')==='2028-02-29' && TodayPoints::nextDay('2026-12-31')==='2027-01-01','윤년·연도 경계');
$base=['on'=>true,'hotCount'=>3,'hotMin'=>2,'hotMax'=>3,'items'=>array_map(fn($r)=>['id'=>$r['id'],'min'=>20,'max'=>40],$catalog)];
$fake=(new ReflectionClass(Db::class))->newInstanceWithoutConstructor();
$svc=new TodayPoints($fake,todayConfig());
foreach ([['on'=>1],['hotCount'=>60],['hotCount'=>-1],['hotMin'=>0],['hotMax'=>1],['hotMax'=>1.5],['items'=>[]],['fixed'=>[]]] as $bad) $reject(fn()=>$svc->save(array_replace($base,$bad)));
foreach ([['min'=>41],['max'=>1001],['max'=>334],['min'=>-1],['min'=>'20'],['name'=>'변조'],['id'=>'game:slot'],['id'=>[]]] as $bad) {
    $b=$base; $b['items'][0]=array_replace($b['items'][0],$bad); $reject(fn()=>$svc->save($b));
}
$b=$base; $b['items'][1]=$b['items'][0]; $reject(fn()=>$svc->save($b));
foreach (['2026-02-30','2026-1-01','tomorrow','2026-12-22\n',null] as $day) $reject(fn()=>$svc->fix(['day'=>$day,'rows'=>[]]));
foreach ([['id'=>'talk','points'=>1001,'hot'=>true],['id'=>'game:roulette','points'=>0,'hot'=>false],['id'=>'talk','points'=>1,'hot'=>1]] as $row) $reject(fn()=>$svc->fix(['day'=>'2026-12-22','rows'=>[$row]]));
echo "today-points unit: $pass passed, $fail failed\n";
if (($argv[1]??'')==='--unit') exit($fail?1:0);
$db=testDb(); $cfg=todayConfig(); $svc=new TodayPoints($db,$cfg);
$savedPolicy=$db->one("SELECT * FROM kg_app_config WHERE config_key='policy'");
$users=[];
try {
    // 이 시험은 전용 DB의 오늘의 포인트 표만 초기화한다.
    foreach (['kg_today_points_fixed','kg_today_points','kg_today_points_days','kg_today_points_rules'] as $table) $db->run("DELETE FROM $table");
    $db->run('UPDATE kg_today_points_settings SET enabled=0');
    $check(!$svc->enabled() && $svc->today()['rows']===[],'비활성은 표시하지 않음');
    $check($svc->amount('talk')===30 && $svc->amount('game','slot')===0,'비활성 기본액과 카지노 0');
    $day=Db::kstDay($db->nowMs()); $tomorrow=TodayPoints::nextDay($day);
    $yesterday=(new DateTimeImmutable($day))->modify('-1 day')->format('Y-m-d');
    $db->run('INSERT INTO kg_today_points_days (day,generated) VALUES (?,1)',[$yesterday]);
    foreach (['post','comment','news'] as $id) $db->run('INSERT INTO kg_today_points (day,id,points,hot) VALUES (?,?,60,1)',[$yesterday,$id]);
    $svc->save($base);
    $svc->fix(['day'=>$day,'rows'=>[['id'=>'talk','points'=>123,'hot'=>true],['id'=>'game:race3d','points'=>321,'hot'=>false],['id'=>'game','points'=>45,'hot'=>false]]]);
    $svc->fix(['day'=>$tomorrow,'rows'=>[['id'=>'talk','points'=>777,'hot'=>true]]]);
    $reject(fn()=>$svc->fix(['day'=>$yesterday,'rows'=>[]]));
    $children=[];
    for($i=0;$i<4;$i++) {
        $proc=proc_open([PHP_BINARY,__FILE__,'--race'],[0=>['pipe','r'],1=>['pipe','w'],2=>['pipe','w']],$pipes);
        if(!is_resource($proc)) throw new RuntimeException('동시 프로세스 시작 실패');
        fclose($pipes[0]); $children[]=[$proc,$pipes];
    }
    $results=[];
    foreach($children as [$proc,$pipes]) {
        $results[]=stream_get_contents($pipes[1]); $err=stream_get_contents($pipes[2]); fclose($pipes[1]); fclose($pipes[2]);
        $check(proc_close($proc)===0 && $err==='','동시 생성 프로세스 성공');
    }
    $check(count(array_unique($results))===1,'네 프로세스가 동일한 하루 값');
    $today=$svc->today(); $rows=array_column($today['rows'],null,'id');
    $check(count($rows)===58 && (int)$db->one('SELECT COUNT(*) AS n FROM kg_today_points WHERE day=?',[$day])['n']===58,'58행 한 번만 확정');
    $check($rows['talk']['points']===123 && $rows['game:race3d']['points']===321,'고정값 우선');
    $check(count(array_filter($rows,fn($r,$id)=>$r['hot'] && !str_starts_with($id,'game:'),ARRAY_FILTER_USE_BOTH))===3,'고정 hot을 포함한 hotCount');
    $check(count(array_filter($rows,fn($r,$id)=>$r['hot'] && str_starts_with($id,'game:'),ARRAY_FILTER_USE_BOTH))===TodayPoints::TODAY_GAMES,'오늘의 게임 3개');
    $check(!$rows['post']['hot'] && !$rows['comment']['hot'] && !$rows['news']['hot'],'전날 높은 항목 제외');
    foreach($rows as $id=>$row) if(!in_array($id,['talk','game:race3d','game'],true)) $check(str_starts_with($id,'game:') ? ($row['hot'] ? $row['points']===30 : $row['points']>=3 && $row['points']<=30) : ($row['hot'] ? in_array($row['points'],[60,90],true) : $row['points']===30),'오늘은 이전 범위와 배수, 게임은 3~30P·오늘의 게임 30P');
    $check($today['resetAt']===(new DateTimeImmutable($tomorrow,new DateTimeZone('Asia/Seoul')))->getTimestamp()*1000,'한국 자정 밀리초');
    $reject(fn()=>$svc->fix(['day'=>$day,'rows'=>[]]),409);
    $check($svc->amount('game')===45 && $svc->amount('game','unknown')===45,'게임 누락·미등록 일반 활동값');
    foreach(TodayPoints::CASINO as $game) $check($svc->amount('game',$game)===0,'카지노 0P');
    $origin='https://today-test.invalid'; $auth=new GuestCookieAuth($db,bin2hex(random_bytes(24)),$origin);
    $app=new App($db,$auth,new KgCouponClient($db,3),false,$cfg);
    $app->requireTalkLogin=true;
    $check($app->handle(new Request('GET','/v1/today-points',[],''))[1]===$today,'로그인 강제 모드에서도 오늘만 공개');
    $check($app->handle(new Request('GET','/v1/today-points',[],'',['day'=>$tomorrow]))[0]===422,'미래 조회 인자 거부');
    $app->requireTalkLogin=false;
    $check($app->handle(new Request('GET','/v1/features',[],''))[1]['todaypoints']===true,'실제 적립 기능과 표시 동기화');
    [$uid,$cookie]=$auth->issue(new Request('POST','/v1/auth/guest',['origin'=>$origin],'')); $users[]=$uid;
    $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id,user_id) VALUES (?,?)',['@today-'.$uid.':test.invalid',$uid]);
    $cookie=explode(';',$cookie)[0];
    $req=fn($body,$key=null)=>$app->handle(new Request('POST','/v1/activity',['origin'=>$origin,'cookie'=>$cookie,'idempotency-key'=>$key??bin2hex(random_bytes(12))],json_encode($body)));
    $key=bin2hex(random_bytes(12)); $body=['act'=>'game','game'=>'race3d','ref'=>bin2hex(random_bytes(12))];
    $first=$req($body,$key);
    $check($first[0]===200 && $first[1]['credited']===321 && $first[1]['balance']===321,'게임 표시액과 실제 적립 일치');
    $check($req($body,$key)===$first && $req($body)[1]['credited']===0,'요청 재전송과 ref 중복 차단');
    $check($req(['act'=>'game','game'=>'slot'])[1]['credited']===0,'카지노 HTTP 0P');
    $check($req(['act'=>'talk','points'=>999])[0]===422 && $req(['act'=>'game','game'=>[]])[0]===422,'금액 주입·게임 형식 거부');
    $check($req(['act'=>'talk'])[1]['credited']===123 && $req(['act'=>'talk'])[1]['credited']===0,'오늘 값 60초 제한');
    $listed=$app->handle(new Request('GET','/v1/activity',['cookie'=>$cookie],''));
    $check(array_column($listed[1]['rows'],'points','id')['talk']===123,'활동 목록도 오늘 값');
    $limitedCfg=todayConfig(['daily'=>['caps'=>['activity'=>500]]]);
    $limitedLedger=new Ledger($db,$limitedCfg);
    $limitedActivity=new Activity($db,$limitedCfg,$limitedLedger);
    $limited=$db->tx(function() use ($uid,$limitedLedger,$limitedActivity) {
        $limitedLedger->lockWallet($uid);
        return $limitedActivity->claim($uid,['act'=>'game','game'=>'race3d','ref'=>bin2hex(random_bytes(12))]);
    });
    $check($limited['credited']===0 && $limited['balance']===444,'오늘 값도 기존 하루 한도 초과 시 전액 미지급');
    $rateId='act:'.substr(hash('sha256',$uid),0,32);
    $db->run('INSERT INTO kg_rate_limits (user_id,window_start,hits) VALUES (?,?,19) ON DUPLICATE KEY UPDATE hits=19',[$rateId,gmdate('Y-m-d H:i:00')]);
    $check($req(['act'=>'game','game'=>'slot'])[0]===200 && $req(['act'=>'game','game'=>'slot'])[0]===429,'오늘 값에서도 분당 20회');
    $app->admin->user='today-admin'; $pw=bin2hex(random_bytes(20)); $app->admin->passHash=password_hash($pw,PASSWORD_DEFAULT);
    $app->admin->secret=bin2hex(random_bytes(24)); $app->admin->totpSecret=str_repeat('A',32);
    $login=$app->handle(new Request('POST','/v1/admin/login',['x-kg-admin'=>'1'],json_encode(['user'=>'today-admin','password'=>$pw,'otp'=>Admin::totp($app->admin->totpSecret,intdiv(time(),30))])));
    $adminCookie=explode(';',$login[2]['Set-Cookie'])[0];
    $adminReq=fn($method,$path,$body=[],$headers=[])=>$app->handle(new Request($method,$path,$headers+['cookie'=>$adminCookie,'x-kg-admin'=>'1','idempotency-key'=>bin2hex(random_bytes(12))],json_encode((object)$body)));
    $check($adminReq('GET','/v1/admin/today-points',[],['cookie'=>$cookie])[0]===401,'일반 회원 관리 거부');
    $check($adminReq('POST','/v1/admin/today-points',$base,['x-kg-admin'=>''])[0]===403,'관리 쓰기 헤더');
    $check($adminReq('POST','/v1/admin/today-points',$base,['idempotency-key'=>''])[0]===422,'관리 멱등키 필수');
    $check(count($adminReq('GET','/v1/admin/today-points')[1]['items'])===58,'관리자 전체 이름 목록');
    $k=bin2hex(random_bytes(12)); $saved=$adminReq('POST','/v1/admin/today-points',$base,['idempotency-key'=>$k]);
    $check($saved[0]===200 && $adminReq('POST','/v1/admin/today-points',$base,['idempotency-key'=>$k])===$saved,'설정 멱등 저장');
    $off=array_replace($base,['on'=>false]);
    $check($adminReq('POST','/v1/admin/today-points',$off,['idempotency-key'=>$k])[0]===409,'관리 멱등키 충돌');
    $check($adminReq('POST','/v1/admin/today-points/fix',['day'=>$day,'rows'=>[]])[0]===409,'확정된 오늘 관리자 변경 금지');
    $check($adminReq('POST','/v1/admin/today-points/fix',['day'=>$tomorrow,'rows'=>[['id'=>'talk','points'=>777,'hot'=>true]]])[0]===200,'미래 고정값 예약');
    $check(!$db->one('SELECT 1 FROM kg_today_points WHERE day>?',[$day]),'내일 난수 미생성');
    $check((bool)$db->one("SELECT 1 FROM kg_admin_audit WHERE action='todaypoints.save'"),'감사 기록');
    $svc->save($off);
    $check(!$app->handle(new Request('GET','/v1/features',[],''))[1]['todaypoints'] && $svc->amount('talk')===30,'끄기 즉시 기본액 복구');
    $svc->save($base); $check($svc->today()===$today,'재활성화해도 오늘 값 불변');
    // DB 시계를 다음 한국 날짜로 이동해 저장한 설정의 발효를 확인한다.
    $clock=$db->pdo->prepare('SET timestamp=?');
    $clock->bindValue(1,intdiv($today['resetAt'],1000)+1,PDO::PARAM_INT);
    $clock->execute();
    $next=$svc->today(); $nextRows=array_column($next['rows'],null,'id');
    $check($next['day']===$tomorrow && $nextRows['talk']['points']===777,'다음 날 고정값 적용');
    foreach($nextRows as $id=>$r) if($id!=='talk') $check($r['hot'] ? $r['points']>=40 && $r['points']<=120 : $r['points']>=20 && $r['points']<=40,'내일부터 새 범위 적용');
    foreach($rows as $id=>$r) if($r['hot'] && $id!=='talk') $check(!$nextRows[$id]['hot'],'연속 hot 제외');
    $db->run('SET timestamp=0');
} finally {
    $db->run('SET timestamp=0');
    foreach($users as $uid) foreach(['kg_idempotency','kg_rate_limits','kg_daily_reward_counters','kg_reward_ledger','kg_reward_wallets','kg_matrix_accounts','kg_accounts'] as $table) $db->run("DELETE FROM $table WHERE user_id=?",[$uid]);
    foreach(['kg_today_points_fixed','kg_today_points','kg_today_points_days','kg_today_points_rules'] as $table) $db->run("DELETE FROM $table");
    $db->run('UPDATE kg_today_points_settings SET enabled=0');
    if($savedPolicy) $db->run("UPDATE kg_app_config SET config_value=?,policy_version=? WHERE config_key='policy'",[$savedPolicy['config_value'],$savedPolicy['policy_version']]);
}
echo "today-points total: $pass passed, $fail failed\n";
exit($fail?1:0);
