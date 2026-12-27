<?php
declare(strict_types=1);
// php deploy/talk/tests/PasskeyTest.php (가짜 톡 서버 + 가짜 인증기)
require __DIR__ . '/../talk-api/Passkey.php';

$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$dir = sys_get_temp_dir() . '/talk-pk-' . bin2hex(random_bytes(4)); mkdir($dir); mkdir("$dir/rate"); mkdir("$dir/pk");
file_put_contents("$dir/o.cnf", "[req]\ndistinguished_name=dn\n[dn]\n"); $EC = ['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1', 'private_key_bits' => 2048, 'config' => "$dir/o.cnf"];
$jk = openssl_pkey_new($EC); openssl_pkey_export($jk, $jpem, null, ['config' => "$dir/o.cnf"]); file_put_contents("$dir/jwt.pem", $jpem);
$jpub = openssl_pkey_get_details($jk)['key'];
file_put_contents("$dir/admins.json", json_encode(['owner' => '@boss:talk.test', 'admins' => ['@helper:talk.test' => ['at' => 1, 'by' => '@boss:talk.test']], 'log' => []]));
$cfg = ['synapse' => 'http://127.0.0.1:18008', 'serverName' => 'talk.test', 'origin' => 'https://talk.test', 'dir' => $dir, 'rateDir' => "$dir/rate", 'adminToken' => 'adm',
    'passkey' => ['on' => true, 'dir' => "$dir/pk", 'jwtKey' => "$dir/jwt.pem"]];
$H = ['origin' => 'https://talk.test', 'sec-fetch-site' => 'same-origin'];
$tokens = ['t-minsu-0001' => '@minsu:talk.test', 't-boss-00001' => '@boss:talk.test', 't-helper-001' => '@helper:talk.test', 't-norec-0001' => '@norec:talk.test'];
$state = []; $loggedOut = []; $jwtSeen = [];
$http = function (string $m, string $url, string $tok, ?array $d) use (&$tokens, &$state, &$loggedOut) {
    if (str_ends_with($url, '/account/whoami')) return isset($tokens[$tok]) ? [200, ['user_id' => $tokens[$tok], 'device_id' => 'D']] : [401, null];
    if (preg_match('#/admin/v2/users/(.+)$#', $url, $x)) { $u = rawurldecode($x[1]); return isset($state[$u]['gone']) ? [404, null] : [200, ['name' => $u, 'admin' => $u === '@root:talk.test', 'deactivated' => isset($state[$u]['deact']), 'locked' => isset($state[$u]['locked'])]]; }
    if (str_contains($url, 'com.kkakkabatalk.keybox')) return ($tokens[$tok] ?? '') === '@norec:talk.test' ? [404, null] : [200, ['key' => 'k']];
    if (str_ends_with($url, '/logout')) { $loggedOut[] = $tok; return [200, []]; }
    if (str_contains($url, 'account_data/com.kkakkabatalk.passkey') && $m === 'PUT') { $state['notice'][] = [$tokens[$tok] ?? '', $d]; return [200, []]; }
    return [500, null];
};
$raw2der = function (string $r) { $i = fn ($v) => (ord(($v = ltrim($v, "\0"))[0] ?? "\0") & 0x80 ? "\0" . $v : ($v === '' ? "\0" : $v)); $a = $i(substr($r, 0, 32)); $b = $i(substr($r, 32)); $body = "\x02" . chr(strlen($a)) . $a . "\x02" . chr(strlen($b)) . $b; return "\x30" . chr(strlen($body)) . $body; };
$login = function (string $url, array $d, string $ip) use ($jpub, $raw2der, &$jwtSeen) {
    if ($d['type'] === 'm.login.password') return $d['password'] === 'pw-ok-1234' ? [200, ['user_id' => $d['identifier']['user'], 'access_token' => 'reauth-tok']] : [403, null];
    if ($d['type'] === 'm.login.token') return $d['token'] === 'social-ok-1' ? [200, ['user_id' => '@minsu:talk.test', 'access_token' => 'reauth-tok2']] : [403, null];
    if ($d['type'] === 'org.matrix.login.jwt') {
        [$h, $p, $s] = explode('.', $d['token']); $dec = fn ($x) => base64_decode(strtr($x, '-_', '+/'));
        $ok = openssl_verify("$h.$p", $raw2der($dec($s)), $jpub, OPENSSL_ALGO_SHA256) === 1; $c = json_decode($dec($p), true); $jwtSeen[] = $c;
        return $ok && $c['exp'] > $c['iat'] ? [200, ['user_id' => '@' . $c['sub'] . ':talk.test', 'access_token' => 'real-tok', 'device_id' => 'NEW']] : [403, null];
    }
    return [400, null];
};
$run = function (array $q, ?string $tok = null, int $now = 1_000_000, array $hh = []) use ($cfg, $http, $login, $H) {
    array_map('unlink', glob($cfg['rateDir'] . '/*') ?: []); // 횟수 제한은 이 시험의 대상이 아님
    $r = (new Passkey($cfg, $http, $login, fn () => null))->handle('POST', $hh + $H + ($tok ? ['authorization' => "Bearer $tok"] : []), json_encode($q), '10.0.0.1', $now);
    return [$r[0], json_decode(json_encode($r[1]), true)];
};

// 가짜 인증기 (ES256, CBOR 최소 구현)
$cb = function ($v) use (&$cb) {
    $hd = fn (int $t, int $n) => $n < 24 ? chr($t << 5 | $n) : ($n < 256 ? chr($t << 5 | 24) . chr($n) : chr($t << 5 | 25) . pack('n', $n));
    if (is_int($v)) return $v >= 0 ? $hd(0, $v) : $hd(1, -1 - $v);
    if (is_array($v) && isset($v['b'])) return $hd(2, strlen($v['b'])) . $v['b'];
    if (is_string($v)) return $hd(3, strlen($v)) . $v;
    $o = $hd(5, count($v['m'])); foreach ($v['m'] as [$k, $x]) $o .= $cb($k) . $cb($x); return $o;
};
$e = fn (string $s) => rtrim(strtr(base64_encode($s), '+/', '-_'), '=');
$rp = hash('sha256', 'talk.test', true);
$newKey = function (bool $synced = false) use ($EC) { $k = openssl_pkey_new($EC); return ['k' => $k, 'id' => random_bytes(16), 'n' => 0, 'be' => $synced]; };
$create = function (array $key, string $chal, string $origin = 'https://talk.test') use ($cb, $e, $rp) {
    $d = openssl_pkey_get_details($key['k'])['ec'];
    $cose = $cb(['m' => [[1, 2], [3, -7], [-1, 1], [-2, ['b' => str_pad($d['x'], 32, "\0", STR_PAD_LEFT)]], [-3, ['b' => str_pad($d['y'], 32, "\0", STR_PAD_LEFT)]]]]);
    $ad = $rp . chr(0x45 | ($key['be'] ? 0x08 : 0)) . pack('N', 0) . str_repeat("\0", 16) . pack('n', 16) . $key['id'] . $cose;
    return ['clientDataJSON' => $e(json_encode(['type' => 'webauthn.create', 'challenge' => $chal, 'origin' => $origin])), 'attestationObject' => $e($cb(['m' => [['fmt', 'none'], ['attStmt', ['m' => []]], ['authData', ['b' => $ad]]]]))];
};
$get = function (array &$key, string $chal, ?int $count = null, string $origin = 'https://talk.test') use ($e, $rp) {
    $count ??= ++$key['n'];
    $ad = $rp . chr(0x05 | ($key['be'] ? 0x08 : 0)) . pack('N', $count); $cd = json_encode(['type' => 'webauthn.get', 'challenge' => $chal, 'origin' => $origin]);
    openssl_sign($ad . hash('sha256', $cd, true), $sig, $key['k'], OPENSSL_ALGO_SHA256);
    return ['do' => 'login', 'id' => $e($key['id']), 'clientDataJSON' => $e($cd), 'authenticatorData' => $e($ad), 'signature' => $e($sig)];
};
$reg = function (string $tok, array $key, array $extra = ['password' => 'pw-ok-1234']) use ($run, $create) {
    [$s, $o] = $run(['do' => 'reg-options'] + $extra, $tok); if ($s !== 200) return [$s, $o];
    return $run(['do' => 'register', 'name' => '내 폰'] + $create($key, $o['publicKey']['challenge']), $tok);
};
$at = 1_000_000; // 지금 시각: 도전값은 5분만 살아 있어 로그인과 같은 시각에 받는다
$opt = function () use ($run, &$at) { return $run(['do' => 'login-options'], null, $at)[1]['publicKey']['challenge']; };

$off = $cfg; $off['passkey']['on'] = false;
$check((new Passkey($off, $http, $login))->handle('POST', $H, '{"do":"login-options"}', '', 1)[0] === 503, '스위치가 꺼져 있으면 쓸 수 없음');
$check($run(['do' => 'login-options'], null, 1, ['origin' => 'https://evil.test'])[0] === 403, '다른 사이트 요청은 막음');
$k1 = $newKey();
$check($reg('t-minsu-0001', $k1, [])[0] === 403, '다시 확인 없이는 등록 못 함');
$check($reg('t-minsu-0001', $k1, ['password' => 'wrong-pass'])[0] === 403, '틀린 비밀번호로는 등록 못 함');
$check($reg('t-boss-00001', $newKey())[0] === 403 && $reg('t-helper-001', $newKey())[0] === 403, '총관리자·관리자는 등록 못 함');
$check($reg('t-norec-0001', $newKey())[0] === 409, '복구 키가 없으면 먼저 만들게 함');
[$s, $o] = $run(['do' => 'reg-options', 'password' => 'pw-ok-1234'], 't-minsu-0001');
$check($s === 200 && array_column($o['publicKey']['pubKeyCredParams'], 'alg') === [-7, -257] && $o['publicKey']['authenticatorSelection']['userVerification'] === 'required', 'ES256·RS256만, 사용자 확인 필수');
$check(in_array('reauth-tok', $loggedOut, true), '다시 확인에 쓴 토큰은 바로 로그아웃');
$check($o['publicKey']['user']['id'] !== $e('@minsu:talk.test') && strlen(base64_decode(strtr($o['publicKey']['user']['id'], '-_', '+/'))) === 32, 'user handle은 아이디와 관계없는 무작위');
$check($run(['do' => 'register'] + $create($k1, $o['publicKey']['challenge'], 'https://evil.talk.test'), 't-minsu-0001')[0] === 403, '하위 도메인 origin도 거부');
$check($run(['do' => 'register'] + $create($k1, $o['publicKey']['challenge']), 't-minsu-0001')[0] === 403, '도전값은 한 번만(실패해도 지워짐)');
[$s, $o2] = $run(['do' => 'reg-options', 'loginToken' => 'social-ok-1'], 't-minsu-0001');
$check($s === 200 && $run(['do' => 'register'] + $create($k1, $o2['publicKey']['challenge']), 't-boss-00001')[0] === 403, '간편 로그인으로 다시 확인. 다른 사람 토큰으로는 그 도전값을 못 씀');
[$s, $r] = $reg('t-minsu-0001', $k1);
$check($s === 200 && count($r['items']) === 1 && str_contains($r['notice'], '24시간'), '등록하면 알림 문구와 함께 목록에 보임');
$check(($state['notice'][0][0] ?? '') === '@minsu:talk.test' && ($state['notice'][0][1]['name'] ?? '') === '내 폰', '다른 기기가 알게 계정 자료에 남김');
[$s, $o3] = $run(['do' => 'reg-options', 'password' => 'pw-ok-1234'], 't-minsu-0001'); [$s, $r] = $run(['do' => 'register'] + $create($k1, $o3['publicKey']['challenge']), 't-minsu-0001');
$check($s === 403 && $r['code'] === 'BAD_PASSKEY', '이미 있는 패스키 번호로 다시 등록하면 403');
$T = 1_000_000;
$at = $T + 10; [$s, $r] = $run($get($k1, $opt()), null, $T + 10);
$check($s === 403 && $r['code'] === 'PASSKEY_WAIT', '24시간 안에는 로그인에 못 씀');
$T2 = $T + 86_401; $at = $T2;
[$s, $r] = $run($get($k1, $opt()), null, $T2);
$check($s === 200 && $r['user_id'] === '@minsu:talk.test' && $r['access_token'] === 'real-tok' && $r['recovery'] === true, '24시간 뒤 패스키로 로그인, 복구 키 화면으로');
$check(!str_contains(json_encode($r), 'eyJ') && end($jwtSeen)['sub'] === 'minsu' && end($jwtSeen)['exp'] - end($jwtSeen)['iat'] === 30 && end($jwtSeen)['iss'] === 'kkb-passkey' && end($jwtSeen)['aud'] === 'synapse', 'JWT는 앱에 주지 않고 30초짜리');
$c = $opt(); $a = $get($k1, $c); $run($a, null, $T2); $check($run($a, null, $T2)[0] === 403, '같은 서명 다시 보내기는 막음');
$bad = $get($k1, $opt()); $bad['signature'] = $e(str_repeat('x', 70)); $unk = $newKey(); $u = $get($unk, $opt());
$rb = $run($bad, null, $T2); $ru = $run($u, null, $T2);
$check($rb === $ru && $rb[0] === 403, '없는 패스키와 틀린 서명은 같은 답');
$check($run($get($k1, $opt(), null, 'https://evil.talk.test'), null, $T2)[0] === 403, '로그인도 origin은 글자까지');
$check($run($get($k1, $opt(), 1), null, $T2)[0] === 403 && ($at = $T2 + 60) && $run($get($k1, $opt()), null, $T2 + 60)[1]['code'] === 'PASSKEY_OFF', '기기에 묶인 패스키의 횟수가 줄면 거부하고 끔');
$k2 = $newKey(true); $reg('t-minsu-0001', $k2);
$k2['n'] = 0; $at = $T2 + 86_401; [$s] = $run($get($k2, $opt(), 0), null, $T2 + 86_401);
$at = $T2 + 86_402; [$s2] = $run($get($k2, $opt(), 0), null, $T2 + 86_402);
$items = $run(['do' => 'list'], 't-minsu-0001')[1]['items'];
$check($s === 200 && $s2 === 200 && end($items)['synced'] === true, '동기화 패스키의 횟수 0/0은 통과');
for ($i = 0; $i < 3; $i++) $reg('t-minsu-0001', $newKey());
[$s] = $reg('t-minsu-0001', $newKey());
$check($s === 409, '한 회원 5개까지');
$items = $run(['do' => 'list'], 't-minsu-0001')[1]['items'];
$r = $run(['do' => 'after-change', 'keep' => [$items[1]['id']]], 't-minsu-0001')[1]['items'];
$check(count($r) === 1 && $r[0]['id'] === $items[1]['id'], '비밀번호 변경 뒤 고른 것만 남김');
$state['@minsu:talk.test']['locked'] = 1; $at = $T2 + 99_999; [$s] = $run($get($k2, $opt(), 0), null, $T2 + 99_999); $check($s === 401, '잠긴 계정은 401');
unset($state['@minsu:talk.test']['locked']); $state['@minsu:talk.test']['deact'] = 1; [$s] = $run($get($k2, $opt(), 0), null, $T2 + 99_999); $check($s === 403, '탈퇴한 계정은 403');
Passkey::forgetUser($cfg, '@minsu:talk.test');
$check($run(['do' => 'list'], 't-minsu-0001')[1]['items'] === [], '탈퇴·임시 번호·관리자 지정 때 모두 지움');
$check(strlen(Passkey::rawSig((function () use ($EC) { $k = openssl_pkey_new($EC); openssl_sign('x', $d, $k, OPENSSL_ALGO_SHA256); return $d; })())) === 64, 'JWT 서명은 64바이트');

echo "passkey: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
