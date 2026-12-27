<?php
declare(strict_types=1);
// php deploy/talk/tests/PushTest.php (DB·서버 필요 없음, 가짜 Synapse와 가짜 알림 서버)
require __DIR__ . '/../talk-api/PushGate.php';

$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$dir = sys_get_temp_dir() . '/talk-push-' . bin2hex(random_bytes(4));
$cfg = ['synapse' => 'http://127.0.0.1:18008', 'origin' => 'https://talk.test', 'rateDir' => "$dir/rate", 'push' => ['dir' => "$dir/key", 'url' => 'https://talk.test/_matrix/push/v1/notify']];
$pem = fn (string $d, string $pub) => openssl_pkey_get_private("-----BEGIN EC PRIVATE KEY-----\n" . chunk_split(base64_encode(hex2bin('30770201010420') . $d . hex2bin('a00a06082a8648ce3d030107a144034200') . $pub), 64, "\n") . "-----END EC PRIVATE KEY-----\n");

// RFC 8291 부록 A의 예시와 한 글자도 다르지 않아야 한다
$ua = 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4'; $auth = 'BTBZMqHH6r4Tts7J_aSIgg';
$as = $pem(Push::unb64('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'), Push::unb64('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8'));
$check(Push::b64((string) Push::seal('When I grow up, I want to be a watermelon', Push::unb64($ua), Push::unb64($auth), '', $as, Push::unb64('DGv6ra1nlYgDCS1FRnbzlw')))
    === 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN', 'RFC 8291 예시');
$check(Push::seal('x', "\x04" . str_repeat("\x01", 64), str_repeat('a', 16), '', $as) === null, '곡선 위에 없는 열쇠');

$sent = []; $answer = 201;
$matrix = fn (string $m, string $url, string $tok) => $tok === 'user-token-minsu' ? [200, ['user_id' => '@minsu:talk.test']] : [401, null];
$send = function (string $url, array $h, string $b) use (&$sent, &$answer) { $sent[] = [$url, $h, $b]; return $answer; };
$p = new Push($cfg, $matrix, $send);
$h = ['origin' => 'https://talk.test', 'authorization' => 'Bearer user-token-minsu'];
$to = 'https://fcm.googleapis.com/fcm/send/abc:DEF';
$reg = fn (array $hh = [], ?string $url = null, ?string $key = null) => $p->handle('POST', $hh + $h, json_encode(['endpoint' => $url ?? $to, 'key' => $key ?? $ua]), '10.0.0.1');

$info = $p->handle('GET', [], '')[1];
$check(strlen(Push::unb64($info['key'])) === 65 && $info['url'] === $cfg['push']['url'], '공개 열쇠');
$check((new Push($cfg, $matrix, $send))->handle('GET', [], '')[1]['key'] === $info['key'], '열쇠는 한 번만 만든다');
$check($reg(['origin' => 'https://evil.test'])[0] === 403, '다른 Origin 거절');
$check($reg(['authorization' => ''])[0] === 401 && $reg(['authorization' => 'Bearer wrong-token-123'])[0] === 401, '로그인한 사람만');
foreach (['http://fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com.evil.test/x', 'https://fcm.googleapis.com:8443/x', 'https://a@fcm.googleapis.com/x', 'https://evilnotify.windows.com/x', "https://fcm.googleapis.com/x\r\nA: b"] as $bad) $check($reg([], $bad)[0] === 422, "막아야 할 주소 $bad");
$check($reg([], 'https://wns2-sg2p.notify.windows.com/w/?token=1')[0] === 200, '윈도 알림 서버');
$check($reg([], null, 'short')[0] === 422, '열쇠 길이');
[$s, $r] = $reg(); $mac = $r['mac'] ?? '';
$check($s === 200 && $mac !== '', '등록');

$dev = fn (array $over = []) => ['app_id' => Push::APP, 'pushkey' => $ua, 'data' => $over + ['endpoint' => $to, 'auth' => $auth, 'mac' => $mac, 'text' => '새 메시지가 있어요.']];
$note = fn (array $d, array $n = []) => $p->notify('POST', json_encode(['notification' => $n + ['event_id' => '$e', 'room_id' => '!r:talk.test', 'devices' => [$d]]]));
$check($note($dev()) === [200, ['rejected' => []]] && count($sent) === 1 && $sent[0][0] === $to, '알림 보내기');
$check(!str_contains($sent[0][2], 'talk.test'), '방 번호가 그대로 보이지 않음');
preg_match('/^Authorization: vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/m', implode("\n", $sent[0][1]), $v);
$sig = Push::unb64($v[3]); $int = fn (string $x) => ($x = ltrim($x, "\0")) !== '' && ord($x[0]) > 127 ? "\0$x" : $x;
[$a, $b] = [$int(substr($sig, 0, 32)), $int(substr($sig, 32))]; $der = "\x02" . chr(strlen($a)) . $a . "\x02" . chr(strlen($b)) . $b;
$pub = openssl_pkey_get_public("-----BEGIN PUBLIC KEY-----\n" . base64_encode(hex2bin('3059301306072a8648ce3d020106082a8648ce3d030107034200') . Push::unb64($v[4])) . "\n-----END PUBLIC KEY-----\n");
$check(strlen($sig) === 64 && openssl_verify("$v[1].$v[2]", "\x30" . chr(strlen($der)) . $der, $pub, OPENSSL_ALGO_SHA256) === 1, '서명 확인');
$check(json_decode(Push::unb64($v[2]), true)['aud'] === 'https://fcm.googleapis.com', '서명은 그 알림 서버에만');

$sent = [];
$check($note($dev(['mac' => 'x']))[1] === ['rejected' => [$ua]] && $sent === [], '등록하지 않은 주소에는 보내지 않음');
$check($note($dev(['endpoint' => 'https://fcm.googleapis.com/other']))[1] === ['rejected' => [$ua]] && $sent === [], '주소만 바꿔치기');
$check($p->notify('POST', json_encode(['notification' => ['counts' => ['unread' => 0], 'devices' => [$dev()]]])) === [200, ['rejected' => []]] && $sent === [], '안 읽은 수만 바뀌면 조용히');
$check($p->notify('POST', '[]')[0] === 400 && $p->notify('GET', '')[0] === 400, '틀린 요청');
$answer = 410; $check($note($dev())[1] === ['rejected' => [$ua]], '앱을 지운 기기는 빼 달라고 답함');
$answer = 503; $check($note($dev())[0] === 502, '알림 서버가 바쁘면 다시 부르게 함');

foreach (['rate', 'key'] as $x) { array_map('unlink', glob("$dir/$x/*") ?: []); @rmdir("$dir/$x"); } @rmdir($dir);
echo "push: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
