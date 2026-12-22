<?php
declare(strict_types=1);
require __DIR__ . '/../talk-api/Suggest.php';

$pass = 0; $fail = 0;
$check = function (bool $ok, string $label) use (&$pass, &$fail): void { if ($ok) $pass++; else { $fail++; echo "FAIL: $label\n"; } };
$dir = sys_get_temp_dir() . '/talk-suggest-' . bin2hex(random_bytes(8));
// 실제 주소와 토큰은 읽지 않는다. 모든 HTTP는 아래 함수로 대체한다.
$token = bin2hex(random_bytes(16)); $admin = bin2hex(random_bytes(16));
$cfg = ['synapse' => 'http://' . long2ip(2130706433), 'origin' => 'test-origin', 'adminToken' => $admin, 'rateDir' => $dir];
$me = '@me:example.test'; $a = '@a:example.test'; $b = '@b:example.test'; $c = '@c:example.test';
$headers = ['origin' => $cfg['origin'], 'authorization' => 'Bearer ' . $token];
$users = []; $data = []; $profiles = []; $listed = []; $calls = []; $fault = ''; $whoStatus = 200;
$http = function ($method, $url, $tok, $body) use (&$users, &$data, &$profiles, &$listed, &$calls, &$fault, &$whoStatus, $token, $admin, $me): array {
    $path = parse_url($url, PHP_URL_PATH); $calls[] = $path;
    if ($method !== 'GET' || $body !== null) throw new RuntimeException('읽기만 허용');
    if (str_ends_with($path, '/account/whoami')) return $tok === $token ? [$whoStatus, ['user_id' => $me]] : [401, null];
    if (str_starts_with($path, '/_synapse/') && $tok !== $admin) throw new RuntimeException('관리자 인증 누락');
    if ($fault !== '' && str_contains($path, $fault)) return [500, ['private' => $a ?? '비공개']];
    if ($path === '/_synapse/admin/v2/users') {
        parse_str(parse_url($url, PHP_URL_QUERY), $q);
        return [200, ['users' => array_slice($listed, (int) $q['from'], (int) $q['limit'])]];
    }
    if (str_ends_with($path, '/accountdata')) {
        $id = rawurldecode(basename(dirname($path)));
        return isset($data[$id]) ? [200, ['global' => $data[$id]]] : [404, null];
    }
    $id = rawurldecode(basename($path));
    if (str_starts_with($path, '/_matrix/client/v3/profile/')) {
        if ($tok !== $token) throw new RuntimeException('프로필 인증 누락');
        return isset($profiles[$id]) ? [200, $profiles[$id]] : [404, null];
    }
    return isset($users[$id]) ? [200, $users[$id]] : [404, null];
};
$reset = function () use (&$users, &$data, &$profiles, &$listed, &$calls, &$fault, &$whoStatus, $me, $a, $b, $c, $dir): void {
    foreach (glob($dir . '/*') ?: [] as $f) unlink($f);
    $users = $data = $profiles = []; $calls = []; $fault = ''; $whoStatus = 200;
    foreach ([$me, $a, $b, $c] as $id) { $users[$id] = ['name' => $id, 'deactivated' => false]; $data[$id] = []; $profiles[$id] = []; }
    $listed = array_values($users);
};
$run = fn ($kind = 'suggest', $body = null, $hh = null, $now = 10000, $method = null) => (new Suggest($cfg, $http))->handle($kind, $method ?? ($kind === 'suggest' ? 'POST' : 'GET'), $hh ?? $headers, $body ?? json_encode(['ids' => [$a, $b]]), $now);
try {
    $reset();
    $check($run() === [200, ['ok' => [$a, $b]]], '정상·입력 순서');
    $check($run('suggest', json_encode(['ids' => [$b, $me, $a, '@missing:example.test']])) === [200, ['ok' => [$b, $a]]], '본인·없는 계정 제외');
    $data[$a]['m.ignored_user_list']['ignored_users'][$me] = [];
    $check($run() === [200, ['ok' => [$b]]], '나를 차단한 후보 제외');
    $profiles[$b]['com.kkakkabatalk.profile_public']['nosuggest'] = true;
    $check($run() === [200, ['ok' => []]], 'nosuggest 제외');
    $reset(); $users[$a]['deactivated'] = true; $users[$b]['deactivated'] = 1;
    $check($run() === [200, ['ok' => []]], '비활성 bool·정수 제외');
    $reset();
    foreach (['', '{', '[]', '{}', '{"ids":{}}', '{"ids":[]}', '{"ids":[null]}', '{"ids":["bad"]}', '{"ids":["@a:bad/path"]}', json_encode(['ids' => array_fill(0, 31, $a)]), json_encode(['ids' => [$a], 'extra' => true]), str_repeat(' ', 16001)] as $body) {
        $check($run('suggest', $body)[0] === 400, '잘못된 본문 400');
    }
    $check($run('suggest', json_encode(['ids' => array_fill(0, 30, $a)]))[0] === 200, '30개 허용');
    foreach (['suggest', 'added'] as $kind) {
        $check($run($kind, null, ['origin' => $cfg['origin']])[0] === 401, '토큰 없음 401');
        $check($run($kind, null, ['authorization' => 'Bearer ' . bin2hex(random_bytes(16))] + $headers)[0] === 401, '틀린 토큰 401');
        $check($run($kind, null, ['origin' => 'other'] + $headers)[0] === 403, '다른 출처 403');
        $check($run($kind, null, null, 10000, 'PUT')[0] === 405, '잘못된 메서드 405');
    }
    $whoStatus = 503; $check($run()[0] === 502, 'whoami 장애'); $whoStatus = 200;
    foreach (['/accountdata', '/profile/', '/v2/users/'] as $faultPath) {
        $fault = $faultPath; $r = $run();
        $check($r[0] === 502 && !str_contains(json_encode($r), $a), '후보 조회 실패 시 정보 없는 오류');
    }
    $reset();
    $data[$a]['com.kkakkabatalk.friends']['friends'][$me] = ['added' => 1];
    $data[$b]['com.kkakkabatalk.friends']['friends'][$me] = ['added' => 2];
    $data[$me]['com.kkakkabatalk.friends']['friends'][$b] = ['added' => 3];
    $check($run('added') === [200, ['ids' => [$a]]], '나를 추가했지만 내가 아직 추가하지 않은 사람만');
    $check($run('added', null, ['authorization' => $headers['authorization']]) === [200, ['ids' => [$a]]], 'Origin 없는 인증 GET');
    $data[$a]['m.ignored_user_list']['ignored_users'][$me] = [];
    $check($run('added') === [200, ['ids' => []]], '역조회 차단 제외');
    unset($data[$a]['m.ignored_user_list']); $profiles[$a]['com.kkakkabatalk.profile_public']['nosuggest'] = true;
    $check($run('added') === [200, ['ids' => []]], '역조회 nosuggest 제외');
    $profiles[$a] = []; $users[$a]['deactivated'] = true;
    $check($run('added') === [200, ['ids' => []]], '역조회 비활성 재검사');
    $reset(); $listed = [];
    for ($i = 0; $i < 1100; $i++) {
        $id = '@u' . $i . ':example.test'; $users[$id] = ['name' => $id, 'deactivated' => false];
        $listed[] = $users[$id]; $data[$id] = []; $profiles[$id] = [];
    }
    $check($run('added') === [200, ['ids' => []]] && count(array_filter($calls, fn ($p) => $p === '/_synapse/admin/v2/users')) === 10
        && count(array_filter($calls, fn ($p) => str_ends_with($p, '/accountdata'))) === 1001, '100명씩 10쪽·최대 1000명');
    foreach ($listed as $u) $data[$u['name']]['com.kkakkabatalk.friends']['friends'][$me] = [];
    $check($run('added') === [200, ['ids' => array_column(array_slice($listed, 0, 50), 'name')]], '반환 최대 50명');
    foreach (['suggest' => 60, 'added' => 20] as $kind => $limit) {
        $reset();
        for ($i = 0; $i < $limit; $i++) $check($run($kind)[0] === 200, '시간 한도 안 허용');
        $check($run($kind)[0] === 429, '시간 한도 초과 429');
        $check($run($kind, null, null, 13599)[0] === 429, '정각 변경으로 한도 우회 불가');
        $check($run($kind, null, null, 13600)[0] === 200, '3600초 뒤 다시 허용');
    }
} finally {
    foreach (glob($dir . '/*') ?: [] as $f) unlink($f);
    if (is_dir($dir)) rmdir($dir);
}
echo "suggest: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
