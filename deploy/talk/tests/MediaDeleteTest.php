<?php
declare(strict_types=1);
// php deploy/talk/tests/MediaDeleteTest.php (DB·서버 필요 없음, 가짜 Synapse)
require __DIR__ . '/../talk-api/MediaDelete.php';

$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$rate = sys_get_temp_dir() . '/talk-rate-' . bin2hex(random_bytes(4));
$cfg = ['synapse' => 'http://127.0.0.1:18008', 'serverName' => 'talk.test', 'adminToken' => 'admin-token-xyz', 'origin' => 'https://talk.test', 'rateDir' => $rate, 'perMinute' => 10];

$events = [
    '$img' => ['room_id' => '!r1:talk.test', 'sender' => '@minsu:talk.test', 'content' => ['msgtype' => 'm.image', 'url' => 'mxc://talk.test/AbC123', 'info' => ['thumbnail_url' => 'mxc://talk.test/Th_1']]],
    '$enc' => ['room_id' => '!r1:talk.test', 'sender' => '@minsu:talk.test', 'content' => ['file' => ['url' => 'mxc://talk.test/Enc9'], 'info' => ['thumbnail_file' => ['url' => 'mxc://other.test/X1']]]],
    '$bad' => ['room_id' => '!r1:talk.test', 'sender' => '@minsu:talk.test', 'content' => ['url' => 'mxc://talk.test/../../x']],
    '$jiyu' => ['room_id' => '!r1:talk.test', 'sender' => '@jiyu:talk.test', 'content' => ['url' => 'mxc://talk.test/J1']],
    '$gone' => ['room_id' => '!r1:talk.test', 'sender' => '@minsu:talk.test', 'content' => ['url' => 'mxc://talk.test/Gone']],
];
$calls = [];
$http = function (string $m, string $url, string $tok) use (&$calls, $events) {
    $calls[] = [$m, $url, $tok];
    if (str_ends_with($url, '/account/whoami')) return $tok === 'user-token-minsu' ? [200, ['user_id' => '@minsu:talk.test']] : [401, ['errcode' => 'M_UNKNOWN_TOKEN']];
    if ($tok !== 'admin-token-xyz') return [403, null];
    if (preg_match('#/fetch_event/(.+)$#', $url, $x)) { $id = rawurldecode($x[1]); return isset($events[$id]) ? [200, ['event' => $events[$id]]] : [404, ['errcode' => 'M_NOT_FOUND']]; }
    if ($m === 'DELETE') return str_ends_with($url, '/Gone') ? [404, null] : [200, ['deleted_media' => [basename($url)], 'total' => 1]];
    if ($m === 'GET' && preg_match('#/_synapse/admin/v1/media/talk\.test/[^/]+$#', $url)) return [200, ['media_info' => ['user_id' => '@minsu:talk.test']]];
    return [500, null];
};
$md = new MediaDelete($cfg, $http);
$h = ['origin' => 'https://talk.test', 'authorization' => 'Bearer user-token-minsu'];
$req = fn (string $ev, array $hh = []) => $md->handle('POST', $hh + $h, json_encode(['roomId' => '!r1:talk.test', 'eventId' => $ev]));

$check($md->handle('GET', $h, '')[0] === 405, 'POST만');
$check($req('$img', ['origin' => 'https://evil.test'])[0] === 403, '다른 Origin 거절');
$check($req('$img', ['authorization' => ''])[0] === 401, '토큰 없으면 401');
$check($req('$img', ['authorization' => 'Bearer wrong-token-123'])[0] === 401, 'Synapse가 거절한 토큰 401');
$check($md->handle('POST', $h, json_encode(['roomId' => 'r1', 'eventId' => '$img']))[0] === 422, '방 id 형식');
$check($md->handle('POST', $h, json_encode(['roomId' => '!r1:talk.test', 'eventId' => '$a/../b?x']))[0] === 422, '이벤트 id 형식');

$calls = [];
[$s, $r] = $req('$img');
$dels = array_values(array_filter($calls, fn ($c) => $c[0] === 'DELETE'));
$check($s === 200 && $r['deleted'] === 2, '원본·미리보기 삭제');
$check(array_column($dels, 1) === ['http://127.0.0.1:18008/_synapse/admin/v1/media/talk.test/AbC123', 'http://127.0.0.1:18008/_synapse/admin/v1/media/talk.test/Th_1'], '설정한 주소의 관리자 API로만');
$check(str_contains($calls[1][1], '/fetch_event/%24img'), '이벤트 id 인코딩');

$calls = [];
$check($req('$enc')[1]['deleted'] === 1 && count(array_filter($calls, fn ($c) => $c[0] === 'DELETE')) === 1, '암호화 방 파일, 다른 서버 파일은 건너뜀');
$check($req('$bad')[1]['deleted'] === 0, '이상한 파일 id는 무시');
$check($req('$jiyu')[0] === 403, '남의 메시지 403');
$check($md->handle('POST', $h, json_encode(['roomId' => '!r2:talk.test', 'eventId' => '$img']))[0] === 403, '다른 방이라고 속이면 403');
$check($req('$none')[0] === 404, '없는 메시지 404');
$check($req('$gone') === [200, ['deleted' => 0]], '이미 지운 파일은 0');
$codes = array_map(fn () => $req('$none')[0], range(1, 6));
$check(in_array(429, $codes, true), '사용자당 분당 10회');
$check(!str_contains(implode(',', array_map('basename', glob("$rate/*") ?: [])), 'minsu'), '횟수 기록 파일 이름에 ID를 쓰지 않음');

// 기존 횟수 제한 시험과 별도로 소유권을 확인한다.
$cases = [
    ['전달한 남의 원본 보존', ['url' => 'mxc://talk.test/Foreign'], ['Foreign' => [200, ['media_info' => ['user_id' => '@jiyu:talk.test']]]], []],
    ['남의 미리보기만 보존', ['url' => 'mxc://talk.test/Own', 'info' => ['thumbnail_url' => 'mxc://talk.test/Foreign']], ['Foreign' => [200, ['media_info' => ['user_id' => '@jiyu:talk.test']]]], ['Own']],
    ['남의 암호화 원본과 본인 미리보기', ['file' => ['url' => 'mxc://talk.test/Foreign'], 'info' => ['thumbnail_file' => ['url' => 'mxc://talk.test/Own']]], ['Foreign' => [200, ['media_info' => ['user_id' => '@jiyu:talk.test']]]], ['Own']],
];
$cases[] = ['조회 404 보존', ['url' => 'mxc://talk.test/Unknown'], ['Unknown' => [404, null]], []];
foreach ([0, 401, 403, 429, 500, 502] as $status) {
    $cases[] = ["조회 실패 $status: 지우지 않고 오류로 알림", ['url' => 'mxc://talk.test/Unknown'], ['Unknown' => [$status, ['media_info' => ['user_id' => '@minsu:talk.test']]]], [], 502];
}
foreach ([null, [], ['user_id' => '@minsu:talk.test'], ['media_info' => null], ['media_info' => 'invalid'], ['media_info' => []], ['media_info' => ['user_id' => null]], ['media_info' => ['user_id' => 1]]] as $response) {
    $cases[] = ['소유자 불명 보존', ['url' => 'mxc://talk.test/Unknown'], ['Unknown' => [200, $response]], []];
}
$cases[] = ['조회 예외도 지우지 않고 오류로 알림', ['url' => 'mxc://talk.test/Unknown'], ['Unknown' => new RuntimeException('조회 실패')], [], 500];
$cases[] = ['조회 404 후 본인 미리보기 삭제', ['url' => 'mxc://talk.test/Unknown', 'info' => ['thumbnail_url' => 'mxc://talk.test/Own']], ['Unknown' => [404, null]], ['Own']];
foreach ($cases as $case) {
    [$name, $content, $responses, $expected] = $case; $status = $case[4] ?? 200;
    $deleted = []; $lookedUp = []; $authorized = true;
    $fake = function (string $method, string $url, string $token) use ($content, $responses, &$deleted, &$lookedUp, &$authorized) {
        if (str_ends_with($url, '/account/whoami')) return [200, ['user_id' => '@minsu:talk.test']];
        $authorized = $authorized && $token === 'admin-token-xyz';
        if (str_contains($url, '/fetch_event/')) return [200, ['event' => ['room_id' => '!r1:talk.test', 'sender' => '@minsu:talk.test', 'content' => $content]]];
        if (!preg_match('#/_synapse/admin/v1/media/talk\.test/([^/]+)$#', $url, $match)) return [500, null];
        $id = $match[1];
        if ($method === 'GET') {
            $lookedUp[] = $id;
            $response = $responses[$id] ?? [200, ['media_info' => ['user_id' => '@minsu:talk.test']]];
            if ($response instanceof Throwable) throw $response;
            return $response;
        }
        if ($method === 'DELETE') {
            $authorized = $authorized && in_array($id, $lookedUp, true);
            $deleted[] = $id;
            return [200, ['deleted_media' => [$id], 'total' => 1]];
        }
        return [500, null];
    };
    $subject = new MediaDelete(array_replace($cfg, ['perMinute' => 1000]), $fake);
    $result = $subject->handle('POST', $h, json_encode(['roomId' => '!r1:talk.test', 'eventId' => '$forward']));
    $check($result[0] === $status && ($status !== 200 || $result[1] === ['deleted' => count($expected)]) && $deleted === $expected && $authorized && count($lookedUp) === count($subject->mediaIds($content)), $name);
}

// 암호화된 방: 서버는 내용을 못 읽으니 화면이 보낸 파일 주소를 쓰되, 올린 사람이 나인 것만 지운다
array_map('unlink', glob("$rate/*") ?: []);
$cipher = $events + ['$cipher' => ['room_id' => '!r1:talk.test', 'sender' => '@minsu:talk.test', 'content' => ['algorithm' => 'm.megolm.v1.aes-sha2', 'ciphertext' => 'xx']]];
$encDels = [];
$md3 = new MediaDelete($cfg, function (string $m, string $url, string $tok) use ($http, $cipher, &$encDels) {
    if (preg_match('#/fetch_event/(.+)$#', $url, $x)) { $id = rawurldecode($x[1]); return isset($cipher[$id]) ? [200, ['event' => $cipher[$id]]] : [404, null]; }
    if ($m === 'GET' && str_ends_with($url, '/Foreign2')) return [200, ['media_info' => ['user_id' => '@jiyu:talk.test']]];
    if ($m === 'DELETE') $encDels[] = basename($url);
    return $http($m, $url, $tok);
});
$send = fn (mixed $media) => $md3->handle('POST', $h, json_encode(['roomId' => '!r1:talk.test', 'eventId' => '$cipher', 'media' => $media]));
$check($send(['mxc://talk.test/Mine1', 'mxc://talk.test/Foreign2', 'mxc://other.test/Z'])[1]['deleted'] === 1 && $encDels === ['Mine1'], '암호화 방: 보낸 주소 중 내가 올린 것만 지움');
$check($send(array_fill(0, 11, 'mxc://talk.test/A'))[0] === 422 && $send('x')[0] === 422, '주소는 10개까지, 목록만');
$check($md3->handle('POST', ['authorization' => 'Bearer user-token-minsu'] + $h, json_encode(['roomId' => '!r1:talk.test', 'eventId' => '$jiyu', 'media' => ['mxc://talk.test/Mine1']]))[0] === 403, '남의 메시지에 주소를 붙여도 403');
array_map('unlink', glob("$rate/*") ?: []); @rmdir($rate);
echo "media delete: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
