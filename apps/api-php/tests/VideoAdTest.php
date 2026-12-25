<?php
declare(strict_types=1);
// run-api.sh의 폐기용 DB만 사용한다: 관리자가 올린 광고 영상의 등록·공개·기간
require __DIR__ . '/../src/autoload.php';

use Kkb\{Config, Db, Ledger};
use Kkb\Http\ApiError;
use Kkb\Services\Videos;

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$cfg = (new ReflectionClass(Config::class))->newInstanceWithoutConstructor();
(new ReflectionProperty(Config::class, 'values'))->setValue($cfg, Config::DEFAULTS);
$v = new Videos($db, $cfg, new Ledger($db, $cfg));
$v->dir = sys_get_temp_dir() . '/kg-video-' . bin2hex(random_bytes(4));
mkdir($v->dir);
$file = 'ad_'.bin2hex(random_bytes(6)).'.mp4';
file_put_contents("$v->dir/$file", random_bytes(64)); file_put_contents("$v->dir/이름.mp4", 'x');
$pass = 0; $fail = 0;
$check = function (bool $ok, string $name) use (&$pass, &$fail): void { if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; } };
$bad = function (array $b) use ($v, $check): void {
    try { $v->adminSave($b, null); $check(false, '거절: ' . json_encode($b, JSON_UNESCAPED_UNICODE)); } catch (ApiError $e) { $check($e->codeName === 'BAD_VIDEO', $e->codeName); }
};
$user = Kkb\Services\Game::uuid();
$db->run('INSERT IGNORE INTO kg_reward_wallets (user_id) VALUES (?)', [$user]);
$ids = fn () => array_column($v->feed($user), 'id');
$good = ['file' => $file, 'title' => '빵집 광고', 'store' => '동네 빵집', 'durationMs' => 20000, 'ad' => true, 'rights' => true];

$check($v->adminList()['files'] === [$file], '영문 이름 파일만 보임');
foreach ([['file' => '../config.php'], ['file' => 'none.mp4'], ['title' => ' '], ['store' => ''], ['durationMs' => 1000], ['durationMs' => '20000'], ['rights' => false]] as $x) $bad($x + $good);
$v->adminSave($good, null); $v->adminSave(['title' => '고친 제목'] + $good, null);
$rows = array_values(array_filter($v->adminList()['videos'], fn ($r) => $r['hls_url'] === "/video_clips/$file"));
$check(count($rows) === 1 && $rows[0]['title'] === '고친 제목' && (int) $rows[0]['ad'] === 1 && $rows[0]['viewers'] === 0, '같은 파일은 고치기');
$id = $rows[0]['id'];
$feed = $v->feed($user);
$mine = array_values(array_filter($feed, fn ($x) => $x['id'] === $id))[0] ?? null;
$check($mine && $mine['ad'] && $mine['tag'] === '광고' && $mine['src'] === "/video_clips/$file", '광고 표시와 주소');
$check(array_column($feed, 'ad') === [...array_filter(array_column($feed, 'ad')), ...array_filter(array_column($feed, 'ad'), fn ($a) => !$a)], '광고 영상 먼저');
$check(in_array(null, array_column($feed, 'src'), true), '개발 환경은 예시 영상 포함');
$v->needFile = true;
$check(!in_array(null, array_column($v->feed($user), 'src'), true), '운영은 파일 있는 영상만');
$start = function (string $x) use ($v, $user): string { try { $v->start($user, $x); return 'OK'; } catch (ApiError $e) { return (string) $e->status; } };
$check($start('long') === '404' && $start($id) === 'OK', '운영은 예시 영상으로 적립 시작 불가');
$v->adminToggle($id, false);
$check(!in_array($id, $ids(), true) && $start($id) === '404', '숨긴 영상');
$v->adminSave($good, gmdate('Y-m-d H:i:s', time() - 60));
$check(!in_array($id, $ids(), true) && $start($id) === '404', '기간이 끝난 영상');
$v->adminSave($good, gmdate('Y-m-d H:i:s', time() + 3600));
$check($start($id) === 'OK', '기간이 남은 영상');
// 다른 기기에서 시작하면 기존 세션은 더 이상 적립할 수 없고, 다른 사람도 사용할 수 없다.
$oldSession = $v->start($user, $id)['id'];
$newSession = $v->start($user, $id)['id'];
try {
    $v->heartbeat($user, $oldSession, ['seq' => 1, 'state' => 'playing', 'positionMs' => 0]);
    $check(false, '이전 세션 종료');
} catch (ApiError $e) { $check($e->codeName === 'SESSION_ENDED', '이전 세션 종료'); }
try {
    $v->heartbeat('00000000-0000-4000-8000-0000000a0002', $newSession, ['seq' => 1, 'state' => 'playing', 'positionMs' => 0]);
    $check(false, '다른 사람 세션 접근 불가');
} catch (ApiError $e) { $check($e->status === 404, '다른 사람 세션 접근 불가'); }
// 보는 중에 숨기면 적립하지 않고, 다시 공개하면 적립한다
$sid = $v->start($user, $id)['id'];
$beat = function (int $seq, int $pos, string $state = 'playing') use ($v, $db, $user, &$sid): int {
    $db->run('UPDATE kg_video_sessions SET last_seen_at = UTC_TIMESTAMP(3) - INTERVAL 20 SECOND WHERE id = ?', [$sid]);
    return $v->heartbeat($user, $sid, ['seq' => $seq, 'state' => $state, 'positionMs' => $pos])['credited'];
};
$beat(1, 0); $v->adminToggle($id, false);
$check($beat(2, 18500) === 0, '숨긴 뒤에는 적립 없음');
$v->adminToggle($id, true);
$check($beat(3, 19500) === 0, '광고는 끝나기 전에는 적립 없음');
$check($v->end($user, $sid, 1000)['credited'] === 0, '중간에 닫으면 적립 없음');
$sid = $v->start($user, $id)['id']; $beat(1, 18000);
$check($beat(2, 20000, 'ended') === 50, '끝까지 보면 50P');
$sid = $v->start($user, $id)['id']; $beat(1, 19000);
$v->blockKey = random_bytes(32);
$_SERVER['REMOTE_ADDR'] = '192.0.2.1';
$check($beat(2,20000,'ended')===0 && $v->blocks()['rows'][0]['reason']==='ALREADY_REWARDED','광고 중복 적립 차단 기록');
$check(strlen($v->blocks()['rows'][0]['ipHash'])===64 && !str_contains(json_encode($v->blocks()),$_SERVER['REMOTE_ADDR']),'접속 주소 원문 제외');
$check($v->end($user,$sid,20000)['credited']===0 && $v->blocks()['rows'][0]['reason']==='SESSION_ENDED','종료 후 재사용 차단');
file_put_contents("$v->dir/$file", random_bytes(80)); $v->adminSave($good, null);
$same = array_values(array_filter($v->feed($user), fn ($x) => $x['src'] === "/video_clips/$file"));
$check(count($same) === 1 && $same[0]['id'] !== $id, '같은 이름으로 바꾼 파일은 새 영상 하나만 공개');
$sid2 = $v->start($user,$same[0]['id'])['id'];
$play = fn($seq,$pos)=>$v->heartbeat($user,$sid2,['seq'=>$seq,'state'=>'playing','positionMs'=>$pos]);
$play(1,0);
$check($play(2,20000)['credited']===0 && $v->blocks()['rows'][0]['reason']==='POSITION_JUMP','완료 위치만 전송하면 거절');
$play(3,0);
$db->run('UPDATE kg_video_sessions SET last_seen_at=UTC_TIMESTAMP(3)-INTERVAL 20 SECOND WHERE id=?',[$sid2]);
$db->run("UPDATE kg_daily_reward_counters SET value=? WHERE user_id=? AND counter='video_done' AND kst_date=?",
    [$cfg->get('video.dailyLimit'), $user, Db::kstDay($db->nowMs())]);
$check($v->heartbeat($user,$sid2,['seq'=>4,'state'=>'ended','positionMs'=>19000])['credited']===0 && $v->blocks()['rows'][0]['reason']==='DAILY_LIMIT','일일 한도 검사');
$v->adminToggle($same[0]['id'], false);
$db->run('DELETE FROM kg_video_assets WHERE id = ?', [$id]);
array_map('unlink', glob("$v->dir/*") ?: []); rmdir($v->dir);
echo "VideoAd: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
