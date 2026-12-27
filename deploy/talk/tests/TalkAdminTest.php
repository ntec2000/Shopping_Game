<?php
declare(strict_types=1);
require __DIR__ . '/../talk-api/TalkAdmin.php';
$pass = 0; $fail = 0;
$check = static function (bool $ok, string $name) use (&$pass, &$fail): void { if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; } };
$root = sys_get_temp_dir() . '/talk-admin-test-' . bin2hex(random_bytes(6)); mkdir($root, 0700, true);
$cfg = ['synapse' => 'http://127.0.0.1:18008', 'serverName' => 'talk.test', 'adminToken' => 'admin-test-token', 'talkAdmin' => ['secret' => str_repeat('test', 8), 'dir' => $root . '/nonces']];
$clock = 1800000000; $calls = []; $mode = ''; $counter = 0;
$pushers = [];
$ev = static fn (string $type, array $content, string $key = '', string $by = '@old:talk.test') => ['type' => $type, 'state_key' => $key, 'sender' => $by, 'content' => $content];
$in = static fn (string $u, string $m = 'join') => $ev('m.room.member', ['membership' => $m], $u);
$states = [
    'board' => [$ev('m.room.create', ['room_version' => '11']), $ev('com.kkakkabatalk.kind', ['kind' => 'board']), $ev('m.room.power_levels', ['users' => ['@new:talk.test' => 100, '@old:talk.test' => 100, '@sub:talk.test' => 50]]), $in('@old:talk.test', 'leave'), $in('@new:talk.test'), $in('@sub:talk.test')],
    'old' => [$ev('m.room.create', ['room_version' => '11', 'com.kkakkabatalk.kind' => 'board']), $ev('m.room.power_levels', ['users' => ['@old:talk.test' => 0]]), $in('@old:talk.test')],
    'v12' => [$ev('m.room.create', ['room_version' => '12', 'com.kkakkabatalk.kind' => 'board']), $ev('m.room.power_levels', ['users' => []]), $in('@old:talk.test'), $in('@new:talk.test')],
    'direct' => [$ev('m.room.create', ['room_version' => '11']), $ev('m.room.power_levels', ['users' => ['@old:talk.test' => 100]]), $in('@old:talk.test')],
];
$http = static function (string $method, string $url, string $token, ?array $body = null, int $timeout = 10) use ($states, &$pushers, &$calls, &$mode): array {
    $calls[] = [$method, $url, $token, $body];
    if ($mode === 'offline') return [0, null];
    if ($mode === 'throw') throw new RuntimeException('비밀 내용을 기록하면 안 됨');
    if (str_ends_with($url, '/account/whoami')) return [200, ['user_id' => '@admin:talk.test']];
    if (str_contains($url, '/v2/users?')) return [200, ['total' => 5]];
    if (str_contains($url, '/v1/rooms?')) return [200, ['total_rooms' => 2]];
    if (str_ends_with($url, '/server_version')) return [200, ['server_version' => '1.167.0']];
    if (str_contains($url, '/statistics/users/media')) return [200, ['total' => $mode === 'partial-media' ? 101 : 1, 'users' => [['media_length' => 2097152]]]];
    if (str_contains($url, '/event_reports?')) return [200, ['event_reports' => [['received_ts' => 1800000000000, 'room_id' => '!room:talk.test', 'event_id' => '$event', 'user_id' => '@reporter:talk.test', 'sender' => '@bad:talk.test', 'reason' => "신고\x00"]]]];
    if (str_ends_with($url, '/v1/rooms/%21shop%3Atalk.test')) return [200, ['creator' => '@user:talk.test', 'room_type' => 'com.kkakkabatalk.shop', 'joined_members' => 9]];
    if (preg_match('~/v1/rooms/%21(board|old|v12|direct)(%3Atalk\.test)?/state$~D', $url, $m)) return [200, ['state' => $states[$m[1]]]];
    if (str_ends_with($url, '/v1/users/%40user%3Atalk.test/pushers')) return [200, ['pushers' => $pushers]];
    if (str_ends_with($url, '/pushers')) return [404, null];
    if (str_ends_with($url, '/v1/rooms/%21none%3Atalk.test')) return [404, null];
    if (str_contains($url, '/v2/users/')) {
        if ($mode === 'no-user') return [404, null];
        if ($method === 'GET') return [200, ['name' => rawurldecode(basename($url))]];
        return [200, $mode === 'ignored-lock' ? [] : $body];
    }
    if (str_contains($url, '/suspend/')) return [$mode === 'suspend-fail' ? 500 : 200, []];
    if (str_contains($url, '/redact/')) return [$mode === 'redact-denied' ? 403 : 200, ['event_id' => '$redacted']];
    if ($method === 'DELETE') return [200, ['failed_to_kick_users' => $mode === 'kick-failed' ? ['@x:talk.test'] : []]];
    return [500, null];
};
$admin = new TalkAdmin($cfg, $http, static function () use (&$clock): int { return $clock; });
$sign = static function (string $body, ?int $at = null, ?string $nonce = null) use (&$clock, &$counter, $cfg): array {
    $t = (string) ($at ?? $clock); $n = $nonce ?? str_pad((string) ++$counter, 32, '0', STR_PAD_LEFT);
    return ['x-kkb-time' => $t, 'x-kkb-nonce' => $n, 'x-kkb-sign' => hash_hmac('sha256', "$t\n$n\n$body", $cfg['talkAdmin']['secret'])];
};
$req = static function (array $b) use ($admin, $sign): array { $body = json_encode($b); return $admin->handle('POST', $sign($body), $body); };
$statusBody = '{"action":"status"}';
try {
    $check((new TalkAdmin([],$http))->handle('POST', [], '')[0] === 503, '설정 없음');
    $bad = $cfg; $bad['talkAdmin']['secret'] = str_repeat('x', 31);
    $check((new TalkAdmin($bad, $http))->handle('POST', [], '')[0] === 503, '짧은 비밀값');
    foreach (['http://localhost:18008', 'http://127.0.0.1.evil', 'http://user:pass@127.0.0.1', 'http://127.0.0.1/path', 'https://127.0.0.1'] as $url) {
        $bad = $cfg; $bad['synapse'] = $url; $check((new TalkAdmin($bad, $http))->handle('POST', [], '')[0] === 503, 'Synapse 주소 제한 ' . $url);
    }
    $check($admin->handle('OPTIONS', [], '')[0] === 405, 'CORS preflight 안 엶');
    $check($admin->handle('POST', ['origin' => 'https://talk.test'] + $sign($statusBody), $statusBody)[0] === 403, '브라우저 Origin 거절');
    $check($admin->handle('POST', [], $statusBody)[0] === 401, '서명 없음');
    foreach ([-61, 61] as $offset) $check($admin->handle('POST', $sign($statusBody, $clock + $offset), $statusBody)[0] === 401, '시간 만료 ' . $offset);
    foreach ([-60, 60] as $offset) $check($admin->handle('POST', $sign($statusBody, $clock + $offset), $statusBody)[0] === 200, '시간 경계 ' . $offset);
    foreach (['short', str_repeat('x', 65), str_repeat('x', 16) . "\n", '../abcdefghijklmnop'] as $n) $check($admin->handle('POST', $sign($statusBody, null, $n), $statusBody)[0] === 401, 'nonce 형식');
    $headers = $sign($statusBody); $check($admin->handle('POST', $headers, $statusBody . ' ')[0] === 401, '본문 바이트 변조');
    $tampered = $headers; $tampered['x-kkb-time'] = (string) ($clock + 1);
    $check($admin->handle('POST', $tampered, $statusBody)[0] === 401, '시각 변조');
    $tampered = $headers; $tampered['x-kkb-sign'] = str_repeat('g', 64);
    $check($admin->handle('POST', $tampered, $statusBody)[0] === 401, '잘못된 hex');
    $check($admin->handle('POST', $headers, $statusBody)[0] === 200 && $admin->handle('POST', $headers, $statusBody) === [409, ['code' => 'NONCE_REUSED']], '유효 서명·재사용 차단');
    $sameNonce = $sign($statusBody, $clock + 1, $headers['x-kkb-nonce']);
    $check($admin->handle('POST', $sameNonce, $statusBody)[0] === 409, '같은 nonce 새 서명도 거절');
    $future = $sign($statusBody, $clock + 60); $check($admin->handle('POST', $future, $statusBody)[0] === 200, '미래 시각 허용');
    $clock += 61; $check($admin->handle('POST', $future, $statusBody)[0] === 409, '미래 서명 재사용 기간 보존');
    $clock += 60; $check($req(['action' => 'status'])[0] === 200, '만료 nonce 정리');
    $rows = json_decode(file_get_contents($root . '/nonces/nonces.json'), true);
    $check(!isset($rows[hash('sha256', $future['x-kkb-nonce'])]), '만료 항목 제거 확인');
    $calls = []; [$s, $out] = $req(['action' => 'status']);
    $check($s === 200 && $out['server'] === ['users' => 5, 'activeToday' => null, 'rooms' => 2, 'mediaMb' => 2.0, 'version' => '1.167.0'], '상태 매핑');
    $check($out['reports'][0] === ['at' => gmdate('Y-m-d\TH:i:s\Z', 1800000000), 'roomId' => '!room:talk.test', 'eventId' => '$event', 'reporter' => '@reporter:talk.test', 'sender' => '@bad:talk.test', 'reason' => '신고'], '신고 매핑·제어 문자 제거');
    $check(count(array_filter($calls, static fn ($c) => !str_starts_with($c[1], 'http://127.0.0.1:18008/') || $c[2] !== 'admin-test-token')) === 0, '루프백·관리자 토큰만');
    $mode = 'offline'; [$s, $out] = $req(['action' => 'status']);
    $check($s === 200 && count(array_filter($out['server'], static fn ($v) => $v !== null)) === 0 && $out['reports'] === null, '상태 장애는 null');
    $mode = 'partial-media'; $check($req(['action' => 'status'])[1]['server']['mediaMb'] === null, '부분 용량 합계 숨김'); $mode = '';
    foreach ([['action' => 'x'], ['action' => 'block-room', 'roomId' => 'bad'], ['action' => 'block-room', 'roomId' => "!r:talk.test\n"], ['action' => 'redact', 'roomId' => '!r:talk.test', 'eventId' => '$a/../b'], ['action' => 'sanction', 'userId' => '@user:evil.test', 'kind' => 'mute'], ['action' => 'sanction', 'userId' => '@user:talk.test', 'kind' => 'deactivate'], ['action' => 'sanction', 'userId' => [], 'kind' => 'mute']] as $b) {
        $calls = []; $check($req($b)[0] === 422 && $calls === [], '형식·외부 사용자 거절');
    }
    foreach (['{', 'null', str_repeat(' ', 16385)] as $raw) $check($admin->handle('POST', $sign($raw), $raw)[0] === 422, 'JSON·크기 제한');
    $calls = []; $r = $req(['action' => 'redact', 'roomId' => '!r:talk.test', 'eventId' => '$ev']);
    $check($r[0] === 200 && json_encode($r[1]) === '{}' && $calls[0][0] === 'PUT' && str_contains($calls[0][1], '/rooms/%21r%3Atalk.test/redact/%24ev/'), '메시지 redaction');
    $mode = 'redact-denied'; $check($req(['action' => 'redact', 'roomId' => '!r:talk.test', 'eventId' => '$ev'])[0] === 502, '삭제 권한 실패'); $mode = '';
    $sent = []; $pc = $cfg + ['origin' => 'https://talk.test', 'rateDir' => $root . '/rate', 'push' => ['dir' => $root . '/push', 'url' => 'http://127.0.0.1/x']];
    $pa = new TalkAdmin($pc, $http, static function () use (&$clock): int { return $clock; }, static function (string $to, array $h, string $body) use (&$sent): int { $sent[] = [$to, $body]; return 201; });
    $al = static function (array $b) use ($pa, $sign): array { $body = json_encode(['action' => 'order-alert'] + $b); return $pa->handle('POST', $sign($body), $body); };
    $check($al(['userId' => '@user:talk.test', 'kind' => 'new']) === [200, ['devices' => 0]] && $sent === [], '알림을 켜지 않은 사장님');
    require_once __DIR__ . '/../talk-api/PushGate.php'; (new Push($pc))->publicKey(); $ec = openssl_pkey_get_details(openssl_pkey_new(['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1', 'private_key_bits' => 2048, 'config' => $root . '/push/openssl.cnf']) ?: throw new RuntimeException('EC'))['ec'];
    $ua = Push::b64("\x04" . str_pad($ec['x'], 32, "\0", STR_PAD_LEFT) . str_pad($ec['y'], 32, "\0", STR_PAD_LEFT)); $to = 'https://fcm.googleapis.com/fcm/send/a:b';
    $mac = (new Push($pc, static fn () => [200, ['user_id' => '@user:talk.test']]))->handle('POST', ['origin' => 'https://talk.test', 'authorization' => 'Bearer user-token-abc'], json_encode(['endpoint' => $to, 'key' => $ua]))[1]['mac'];
    $pushers = [['app_id' => Push::APP, 'pushkey' => $ua, 'lang' => 'vi', 'data' => ['endpoint' => $to, 'auth' => Push::b64(random_bytes(16)), 'mac' => $mac, 'text' => 'x']], ['app_id' => 'other', 'pushkey' => 'y', 'data' => ['url' => 'http://x']]];
    $check($al(['userId' => '@user:talk.test', 'kind' => 'return'])[0] === 200 && count($sent) === 1 && $sent[0][0] === $to, '등록한 기기에만 보냄');
    $check($al(['userId' => '@user:talk.test', 'kind' => 'x'])[0] === 422 && $al(['userId' => '@a:evil.test', 'kind' => 'new'])[0] === 422 && $al(['userId' => '@user:talk.test', 'kind' => 'new', 'text' => '광고'])[0] === 422 && $al(['userId' => '@none:talk.test', 'kind' => 'new'])[0] === 404 && count($sent) === 1, '정한 말 말고는 보낼 수 없음');
    $check($req(['action' => 'shop-creator', 'roomId' => '!shop:talk.test']) === [200, ['roomId' => '!shop:talk.test', 'creator' => '@user:talk.test', 'room_type' => 'com.kkakkabatalk.shop']], '가게를 만든 사람만 알려 준다');
    $check($req(['action' => 'shop-creator', 'roomId' => '!none:talk.test'])[0] === 404 && $req(['action' => 'shop-creator', 'roomId' => 'bad'])[0] === 422, '없는 가게와 잘못된 번호');
    $own = static fn (string $room, string $u) => $req(['action' => 'room-owner', 'roomId' => $room, 'userId' => $u]);
    $check($own('!board:talk.test', '@new:talk.test') === [200, ['roomId' => '!board:talk.test', 'owner' => true, 'kind' => 'board']] && !$own('!board:talk.test', '@old:talk.test')[1]['owner'] && !$own('!board:talk.test', '@sub:talk.test')[1]['owner'], '지금 방장만: 넘기고 나간 사람과 부방장은 아님');
    $check(!$own('!old:talk.test', '@old:talk.test')[1]['owner'] && $own('!old:talk.test', '@old:talk.test')[1]['kind'] === 'board', '만든 사람이라도 권한을 넘겼으면 아님');
    $check($own('!v12', '@old:talk.test')[1] === ['roomId' => '!v12', 'owner' => true, 'kind' => 'board'] && !$own('!v12', '@new:talk.test')[1]['owner'], '12판 방: 서버 이름 없는 번호, 만든 사람이 방장');
    $check($own('!direct:talk.test', '@old:talk.test')[1]['kind'] === '' && $own('!board:talk.test', 'bad')[0] === 422, '1:1 방은 게시판이 아님, 잘못된 아이디');
    $calls = []; $check($req(['action' => 'block-room', 'roomId' => '!r:talk.test'])[0] === 200 && $calls[0][0] === 'DELETE' && $calls[0][3] === ['block' => true, 'purge' => false], '방 차단·기록 보존');
    $mode = 'kick-failed'; $check($req(['action' => 'block-room', 'roomId' => '!r:talk.test'])[0] === 502, '퇴장 실패를 성공 처리하지 않음'); $mode = '';
    $calls = []; $check($req(['action' => 'sanction', 'userId' => '@admin:talk.test', 'kind' => 'mute'])[0] === 403 && count($calls) === 1, '관리자 자신 제재 거절');
    foreach (['mute', 'suspend', 'lift'] as $kind) {
        $calls = []; $r = $req(['action' => 'sanction', 'userId' => '@user:talk.test', 'kind' => $kind]);
        $writes = array_values(array_filter($calls, static fn ($c) => $c[0] === 'PUT'));
        $expected = match ($kind) { 'mute' => [['locked' => true]], 'suspend' => [['suspend' => true]], 'lift' => [['locked' => false], ['suspend' => false]] };
        $check($r[0] === 200 && array_column($writes, 3) === $expected && !str_contains(json_encode($calls), 'deactivate'), '되돌릴 수 있는 제재 ' . $kind);
    }
    $mode = 'no-user'; $calls = []; $check($req(['action' => 'sanction', 'userId' => '@user:talk.test', 'kind' => 'mute'])[0] === 404 && count($calls) === 2, '없는 계정 생성 방지');
    $mode = 'ignored-lock'; $check($req(['action' => 'sanction', 'userId' => '@user:talk.test', 'kind' => 'mute'])[0] === 502, 'locked 무시하는 서버 거절');
    $mode = 'suspend-fail'; $check($req(['action' => 'sanction', 'userId' => '@user:talk.test', 'kind' => 'lift'])[0] === 502, '해제 일부 실패');
    $mode = 'throw'; $check($req(['action' => 'block-room', 'roomId' => '!r:talk.test'])[0] === 503, '예외 종류만 처리'); $mode = '';
    file_put_contents($root . '/file', 'x'); $bad = $cfg; $bad['talkAdmin']['dir'] = $root . '/file/child';
    $check((new TalkAdmin($bad, $http, static fn () => $clock))->handle('POST', $sign($statusBody), $statusBody)[0] === 503, 'nonce 저장 실패는 거절');
    $raw = file_get_contents($root . '/nonces/nonces.json');
    $check(!str_contains($raw, 'admin-test-token') && !str_contains($raw, 'status') && !str_contains($raw, str_repeat('test', 8)), 'nonce 파일 비밀·본문 없음');
    // 별도 PHP 프로세스 두 개가 같은 서명으로 동시에 진입한다. HTTP는 모두 가짜다.
    $headers = $sign($statusBody);
    $gate = $root . '/start';
    $code = 'require ' . var_export(realpath(__DIR__ . '/../talk-api/TalkAdmin.php'), true) . ';'
        . '$deadline = microtime(true) + 5; while (!is_file(' . var_export($gate, true) . ')) { if (microtime(true) > $deadline) exit(2); usleep(1000); }'
        . '$a = new TalkAdmin(' . var_export($cfg, true) . ', static fn () => [200, []], static fn () => ' . $clock . ');'
        . 'echo $a->handle("POST", ' . var_export($headers, true) . ', ' . var_export($statusBody, true) . ')[0];';
    $workers = [];
    for ($i = 0; $i < 2; $i++) {
        $pipes = []; $process = proc_open([PHP_BINARY, '-r', $code], [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes);
        if (!is_resource($process)) throw new RuntimeException('시험 프로세스 시작 실패');
        fclose($pipes[0]); $workers[] = [$process, $pipes];
    }
    touch($gate); $results = [];
    foreach ($workers as [$process, $pipes]) {
        $results[] = trim(stream_get_contents($pipes[1])); $error = stream_get_contents($pipes[2]);
        fclose($pipes[1]); fclose($pipes[2]);
        $check(proc_close($process) === 0 && $error === '', '동시 요청 프로세스 정상 종료');
    }
    sort($results); $check($results === ['200', '409'], '동시 nonce 재사용은 정확히 하나만 성공');
    file_put_contents($root . '/nonces/nonces.json', '{broken'); $check($req(['action' => 'status'])[0] === 503, '손상 nonce 파일 거절');
} finally {
    $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($root, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST);
    foreach ($it as $f) { if ($f->isDir()) rmdir($f->getPathname()); else unlink($f->getPathname()); } rmdir($root);
}
echo "Talk admin: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
