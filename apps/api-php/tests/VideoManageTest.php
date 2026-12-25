<?php
declare(strict_types=1);
// run-api.sh의 폐기용 DB만 사용한다: 앱 안 관리자의 영상 관리, SNS 링크, 포인트 한꺼번에 바꾸기와 기록
require __DIR__ . '/../src/autoload.php';
use Kkb\{Config, Db, Ledger};
use Kkb\Http\{ApiError, Request};
use Kkb\Auth\GuestCookieAuth;
use Kkb\Services\{Mall, PointsPolicy, Stores, VideoAds, Videos};

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$cfg = Config::load($db); $n = 0; $fail = 0;
$check = function (bool $ok, string $name) use (&$n, &$fail): void { if ($ok) $n++; else { $fail++; echo "FAIL: $name\n"; } };
$code = function (callable $f): string { try { $f(); return 'OK'; } catch (ApiError $e) { return $e->codeName; } };
$hid = bin2hex(random_bytes(4)); $dir = sys_get_temp_dir() . "/kg-vm-$hid"; mkdir($dir);
$auth = new GuestCookieAuth($db, str_repeat('p', 40), 'https://talk.test', '/api', true);
$saved = $db->all("SELECT config_key, config_value, policy_version FROM kg_app_config WHERE config_key IN ('policy', 'videoads')");
foreach (['own', 'adm', 'usr'] as $k) { [$id[$k]] = $auth->issue(new Request('POST', '/v1/auth/guest', ['origin' => 'https://talk.test'], '')); $db->run('INSERT INTO kg_matrix_accounts (matrix_user_id, user_id) VALUES (?, ?)', ["@vm$k$hid:t", $id[$k]]); }
file_put_contents("$dir/admins.json", json_encode(['owner' => "@vmown$hid:t", 'admins' => ["@vmadm$hid:t" => 1]]));
$mall = new Mall($db, $cfg, new Stores($db, $cfg)); $mall->adminsFile = "$dir/admins.json";
$v = new Videos($db, $cfg, new Ledger($db, $cfg)); $v->dir = $dir;
$file = "ad_$hid.mp4"; $file2 = "ad2_$hid.mp4"; file_put_contents("$dir/$file", random_bytes(64)); file_put_contents("$dir/$file2", random_bytes(64));
$save = ['do' => 'save', 'file' => $file, 'title' => '까까바 홍보', 'store' => '까까바', 'durationMs' => 20000, 'rights' => true, 'href' => '#/shop', 'spot' => 'guest'];

$check($code(fn () => $v->manage($id['usr'], $mall)) === 'NOT_ADMIN' && $code(fn () => $v->manage($id['usr'], $mall, $save)) === 'NOT_ADMIN', '회원은 볼 수도 바꿀 수도 없음');
$check($code(fn () => $v->manage($id['adm'], $mall)) === 'OK' && $code(fn () => $v->manage($id['adm'], $mall, $save)) === 'NOT_ADMIN', '일반 관리자는 보기만');
foreach (['javascript:alert(1)', 'http://a.b', '#/x"><b', 'https://a.b/ c'] as $h) $check($code(fn () => $v->manage($id['own'], $mall, ['href' => $h] + $save)) === 'BAD_VIDEO', "나쁜 링크 거절: $h");
$check($code(fn () => $v->manage($id['own'], $mall, ['spot' => 'top'] + $save)) === 'BAD_VIDEO', '없는 자리 거절');
$row = fn ($x, $f) => array_values(array_filter($x['videos'], fn ($r) => str_ends_with((string) $r['hls_url'], "/$f")))[0];
$a = $row($v->manage($id['own'], $mall, $save), $file);
$check($a['spot'] === 'guest' && $a['href'] === '#/shop' && (int) $a['ad'] === 1, '광고로 저장');
$x = $v->manage($id['own'], $mall, ['file' => $file2, 'title' => '둘째'] + $save);
$check($row($x, $file)['spot'] === '' && $row($x, $file2)['spot'] === 'guest', '한 자리에 영상 하나');
$f = array_column($v->feed($id['usr']), null, 'id');
$check($f[$a['id']]['href'] === '#/shop' && $f[$row($x, $file2)['id']]['spot'] === 'guest', '회원 목록에 링크와 자리');
$r = $v->file($file, null); $check($r[0] === 200 && $r[2]['Content-Type'] === 'video/mp4', '공개한 영상 파일');
$r = $v->file($file, 'bytes=10-19'); $check($r[0] === 206 && $r[2]['Content-Range'] === 'bytes 10-19/64' && $r[2]['Content-Length'] === '10', '영상 구간');
$check($v->file($file, 'bytes=-4')[2]['Content-Range'] === 'bytes 60-63/64' && $v->file($file, 'bytes=64-')[0] === 416 && $v->file($file, 'bytes=-')[0] === 416 && $v->file($file, 'lines=1-2')[0] === 416, '끝 구간과 틀린 구간');
$check($code(fn () => $v->file('admins.json', null)) === 'NOT_FOUND' && $code(fn () => $v->file("no_$hid.mp4", null)) === 'NOT_FOUND', '등록하지 않은 파일은 없음');
$x = $v->manage($id['own'], $mall, ['do' => 'toggle', 'id' => $a['id'], 'on' => false]);
$check($code(fn () => $v->file($file, null)) === 'NOT_FOUND', '숨긴 영상은 파일도 없음');
$check(!isset(array_column($v->feed($id['usr']), null, 'id')[$a['id']]), '숨기기');

$ads = new VideoAds($db);
$check(count($ads->sns()) >= 7, '처음부터 공식 영상 일곱 편');
foreach (['https://evil.com/watch', 'http://youtube.com/x', 'https://youtube.com.evil.com/x', 'https://www.youtube.com/a b'] as $u) $check($code(fn () => $v->manage($id['own'], $mall, ['do' => 'sns', 'list' => [['url' => $u, 'title' => 'x', 'on' => true]]])) === 'BAD_SNS', "SNS가 아닌 주소 거절: $u");
$old = $ads->sns(true); $u = 'https://www.tiktok.com/@a/video/1';
$x = $v->manage($id['own'], $mall, ['do' => 'sns', 'list' => [['url' => $u, 'title' => ' 틱톡 ', 'on' => false], ...$old]]);
$check($x['sns'][0]['title'] === '틱톡' && !in_array($u, array_column($ads->sns(), 'url'), true) && $row($x, $file2)['spot'] === 'guest', '숨긴 링크는 관리자만, 영상 자리는 그대로');
$v->manage($id['own'], $mall, ['do' => 'sns', 'list' => $old]);

// 링크 광고: 광고 글을 10초 본 것에만, 한 링크에 한 번
$L = $v->linkAds($id['usr']); $s0 = $L['list'][0]; $s1 = $L['list'][1];
$check($L['seconds'] === 10 && $L['points'] === (int) $cfg->get('video.adPoints') && $s0['text'] !== '' && $s0['rewarded'] === false, '링크 광고 목록');
$check($code(fn () => $v->linkAd($id['usr'], 'sns-0', false)) === 'NOT_FOUND' && $code(fn () => $v->linkAd($id['usr'], ['x'], false)) === 'NOT_FOUND', '없는 링크');
$check($code(fn () => $v->linkAd($id['usr'], $s0['id'], true)) === 'AD_NOT_STARTED', '열지 않고 받기');
$v->linkAd($id['usr'], $s0['id'], false);
$check($code(fn () => $v->linkAd($id['usr'], $s0['id'], true)) === 'AD_TOO_SOON', '10초 전');
$late = fn () => $db->run('UPDATE kg_rate_limits SET window_start = window_start - INTERVAL 11 SECOND WHERE user_id = ?', ['vt:' . substr(hash('sha256', $id['usr'] . '|link'), 0, 33)]);
$late(); $check($code(fn () => $v->linkAd($id['usr'], $s1['id'], true)) === 'AD_NOT_STARTED', '다른 링크로 바꿔 받기');
$r = $v->linkAd($id['usr'], $s0['id'], true); $check($r['credited'] === $L['points'] && $r['rewarded'] && $r['summary']['todayVideos'] === 1, '10초 뒤 적립');
$v->linkAd($id['usr'], $s0['id'], false); $late(); $r = $v->linkAd($id['usr'], $s0['id'], true); $check($r['credited'] === 0 && $r['rewarded'], '두 번은 안 줌');
$check($v->linkAds($id['usr'])['list'][0]['rewarded'] === true, '받은 표시');
$v->manage($id['own'], $mall, ['do' => 'sns', 'list' => [['url' => $s1['url'], 'title' => '글 없음', 'text' => '', 'on' => true]]]);
$check($code(fn () => $v->linkAd($id['usr'], $s1['id'], false)) === 'NOT_FOUND', '광고 글이 없으면 포인트도 없음');
$check($code(fn () => $v->manage($id['own'], $mall, ['do' => 'sns', 'list' => [['url' => $s1['url'], 'title' => 'x', 'text' => str_repeat('가', 121), 'on' => true]]])) === 'BAD_SNS', '긴 광고 글 거절');
$v->manage($id['own'], $mall, ['do' => 'sns', 'list' => $old]);
// 영상 지우기
$del = ['do' => 'delete', 'id' => $row($x, $file2)['id']];
$check($code(fn () => $v->manage($id['adm'], $mall, $del)) === 'NOT_ADMIN' && is_file("$dir/$file2"), '지우기는 총관리자만');
$y = $v->manage($id['own'], $mall, $del);
$check(!is_file("$dir/$file2") && !array_filter($y['videos'], fn ($r) => $r['id'] === $del['id']) && !isset($ads->links()[$del['id']]) && !isset(array_column($v->feed($id['usr']), null, 'id')[$del['id']]), '파일, 목록, 팝업 자리에서 모두 빠짐');
$check($code(fn () => $v->file($file2, null)) === 'NOT_FOUND' && $code(fn () => $v->manage($id['own'], $mall, ['id' => 'nope'] + $del)) === 'NOT_FOUND', '지운 영상과 없는 영상');

$p = new PointsPolicy($db, $cfg, $mall); $keep = $p->get($id['adm'])['values'];
$check($code(fn () => $p->save($id['adm'], ['values' => ['video.adPoints' => 70]])) === 'NOT_ADMIN' && $code(fn () => $p->save($id['own'], ['values' => ['video.adPoints' => 9999]])) === 'BAD_POLICY', '포인트는 총관리자만, 범위 안에서');
$set = ['talk.msgPoints' => 2, 'video.adPoints' => 70, 'video.points' => 20, 'video.dailyLimit' => 5]; $p->save($id['own'], ['values' => $set]);
$now = Config::load($db); foreach ($set as $k => $y) $check($now->get($k) === $y, "저장: $k");
$log = $p->get($id['adm'])['log'][0];
$check($log['by'] === "@vmown$hid:t" && abs($log['at'] - $db->nowMs()) < 60000 && in_array(['key' => 'video.dailyLimit', 'from' => $keep['video.dailyLimit'], 'to' => 5], $log['diff'], true), '누가 언제 얼마로 바꿨는지 기록');
$db->run("UPDATE kg_app_config SET config_value = 'null' WHERE config_key IN ('policy', 'videoads')");
foreach ($saved as $r) $db->run('REPLACE INTO kg_app_config (config_key, config_value, policy_version) VALUES (?, ?, ?)', array_values($r));
foreach ($v->adminList()['videos'] as $r) if (str_contains((string) $r['hls_url'], $hid)) $v->adminToggle($r['id'], false);
array_map('unlink', glob("$dir/*") ?: []); rmdir($dir);
echo "VideoManage: $n passed, $fail failed\n"; exit($fail ? 1 : 0);
