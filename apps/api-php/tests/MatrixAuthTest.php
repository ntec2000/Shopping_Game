<?php
declare(strict_types=1);
// 채팅(Matrix) 계정으로 쇼핑 로그인 (in-process, 가짜 Synapse). tests/run-api.sh가 DB를 준비한 뒤 실행.
require __DIR__ . '/../src/autoload.php';

use Kkb\App;
use Kkb\Auth\GuestCookieAuth;
use Kkb\Config;
use Kkb\Coupons\KgCouponClient;
use Kkb\Db;
use Kkb\Http\Request;
use Kkb\Ledger;

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$origin = 'https://kkakkaba.com';
$app = new App($db, new GuestCookieAuth($db, str_repeat('m', 40), $origin, '/api', true), new KgCouponClient($db, 3), false, Config::load($db));
$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$ip = 0;
$r = function (string $m, string $p, array $h = [], string $b = '') use ($app, &$ip) {
    $h += ['x-test-ip' => 'mx-' . getmypid() . '-' . (++$ip)]; // 분당 제한은 따로 확인
    return $app->handle(new Request($m, $p, $h, $b));
};
$cookieOf = fn (array $res) => preg_match('/kg_sid=([^;]+)/', $res[2]['Set-Cookie'] ?? '', $m) ? 'kg_sid=' . $m[1] : null;
$login = fn (string $tok, ?string $cookie = null, array $h = []) => $r('POST', '/v1/auth/matrix', $h + ['origin' => $origin] + ($cookie ? ['cookie' => $cookie] : []), json_encode(['accessToken' => $tok]));

// 가짜 Synapse: 토큰 → sub
$sfx = bin2hex(random_bytes(3));
$tokens = ['tok-minsu' => "@minsu$sfx:talk.test", 'tok-jiyu' => "@jiyu$sfx:talk.test", 'tok-evil' => "@minsu$sfx:evil.test", 'tok-jiyu2' => "@jiyu$sfx:talk.test", 'tok-new' => "@new$sfx:talk.test"];
$seen = [];
$app->matrix->fetch = function (string $url) use ($tokens, &$seen) {
    $seen[] = $url;
    parse_str((string) parse_url($url, PHP_URL_QUERY), $q);
    if (($q['access_token'] ?? '') === 'tok-down') return [0, null];
    $sub = $tokens[$q['access_token'] ?? ''] ?? null;
    return $sub ? [200, ['sub' => $sub]] : [401, ['errcode' => 'M_UNKNOWN_TOKEN']];
};

$check($login('tok-minsu')[1]['code'] === 'MATRIX_DISABLED', '설정 없으면 503 꺼짐');
$app->matrix->url = 'http://synapse.internal:8008/';
$app->matrix->serverName = 'talk.test';

$check($r('POST', '/v1/auth/matrix', [], json_encode(['accessToken' => 'tok-minsu']))[0] === 403, 'Origin 없으면 403');
$check($login('')[1]['code'] === 'INVALID_TOKEN', '빈 토큰 422');
$check($login(str_repeat('a', 600))[0] === 422, '너무 긴 토큰 422');
$check($login("a b")[0] === 422, '공백 든 토큰 422');
$check($login('tok-bad')[1]['code'] === 'MATRIX_TOKEN_REJECTED', 'Synapse가 거절하면 401');
$check($login('tok-evil')[1]['code'] === 'MATRIX_TOKEN_REJECTED', '다른 서버 이름의 계정 거절');
$check($login('tok-down')[1]['code'] === 'MATRIX_UNREACHABLE', '연결 못 하면 502');
$check(str_starts_with(end($seen), 'http://synapse.internal:8008/_matrix/federation/v1/openid/userinfo?access_token='), '설정한 주소로만 확인');

// 3) 쿠키 없음 → 새 계정
$a = $login('tok-minsu');
$c1 = $cookieOf($a);
$check($a[0] === 200 && $a[1]['isNew'] === true && $a[1]['matrixUserId'] === $tokens['tok-minsu'] && $c1 !== null, '처음이면 새 계정');
$check(str_contains($a[2]['Set-Cookie'], 'HttpOnly') && str_contains($a[2]['Set-Cookie'], 'Secure'), '안전한 쿠키');
$check($r('GET', '/v1/rewards/summary', ['cookie' => $c1])[0] === 200, '받은 쿠키로 조회');
$check($db->one('SELECT COUNT(*) n FROM kg_matrix_accounts WHERE matrix_user_id = ?', [$tokens['tok-minsu']])['n'] == 1, '토큰 대신 ID만 저장');
$check(!$db->one("SELECT 1 FROM kg_matrix_accounts WHERE matrix_user_id LIKE 'tok-%'"), '토큰은 저장하지 않음');

// 1) 다시 로그인 → 같은 계정
$b = $login('tok-minsu', $c1);
$uidA = $db->one('SELECT user_id FROM kg_matrix_accounts WHERE matrix_user_id = ?', [$tokens['tok-minsu']])['user_id'];
$check($b[1]['isNew'] === false && $b[1]['mergedPoints'] === 0, '같은 계정으로 다시 로그인');

// 2) 연결 안 된 게스트 쿠키 → 그 계정에 연결
[, $g, $gh] = $r('POST', '/v1/auth/guest', ['origin' => $origin]);
$gc = $cookieOf([0, 0, $gh]);
$j = $login('tok-jiyu', $gc);
$check($j[1]['isNew'] === false && $db->one('SELECT user_id FROM kg_matrix_accounts WHERE matrix_user_id = ?', [$tokens['tok-jiyu']])['user_id'] === $g['userId'], '게스트 계정에 연결');

// 4) 이미 연결된 ID + 다른 게스트(포인트 있음) → 합치기, 옛 쿠키 무효
[, $g2, $gh2] = $r('POST', '/v1/auth/guest', ['origin' => $origin]);
$gc2 = $cookieOf([0, 0, $gh2]);
$db->tx(fn () => (new Ledger($db, Config::load($db)))->credit($g2['userId'], 700, '시험 적립', 'test:mx:' . $sfx));
$before = (int) $db->one('SELECT balance FROM kg_reward_wallets WHERE user_id = ?', [$uidA])['balance'];
$m = $login('tok-minsu', $gc2);
$check($m[1]['mergedPoints'] === 700 && $m[1]['points'] === $before + 700, '다른 게스트 포인트 합치기');
$check($r('GET', '/v1/rewards/summary', ['cookie' => $gc2])[0] === 401, '합친 옛 쿠키는 무효');
$check($r('GET', '/v1/rewards/summary', ['cookie' => $cookieOf($m)])[0] === 200, '새 쿠키로 조회');

// 다른 Matrix ID에 연결된 계정은 합치지 않음
$jc = $cookieOf($j);
$x = $login('tok-minsu', $jc);
$check($x[1]['mergedPoints'] === 0 && $db->one('SELECT user_id FROM kg_matrix_accounts WHERE matrix_user_id = ?', [$tokens['tok-jiyu']])['user_id'] === $g['userId'], '다른 채팅 계정의 쇼핑 계정은 합치지 않음');
$check($r('GET', '/v1/rewards/summary', ['cookie' => $jc])[0] === 200, '그 계정 쿠키도 그대로');

// 이미 다른 ID에 연결된 쿠키로 새 ID 로그인 → 새 계정
$n = $login('tok-new', $jc);
$check($n[1]['isNew'] === true, '연결된 쿠키면 새 ID는 새 계정');

// 까까바톡 화면: 톡 아이디와 쿠키의 계정이 같아야 한다 (같은 브라우저에서 계정 전환)
$who = fn (string $cookie, string $mx) => $r('GET', '/v1/rewards/summary', ['cookie' => $cookie, 'x-matrix-user' => $mx]);
$check($who($jc, $tokens['tok-jiyu'])[0] === 200, '톡 아이디가 같으면 통과');
$check($who($jc, $tokens['tok-minsu'])[1]['code'] === 'MATRIX_SESSION_MISMATCH', '다른 톡 아이디면 401');
$check($who($jc, '')[0] === 401, '빈 톡 아이디도 401');
$out = $r('POST', '/v1/auth/logout', ['origin' => $origin, 'cookie' => $jc]);
$check($out[0] === 200 && str_contains($out[2]['Set-Cookie'], 'kg_sid=; Path=/api; Max-Age=0'), '로그아웃하면 쿠키 지움');
$check($r('POST', '/v1/auth/logout', ['cookie' => $jc])[0] === 403, '로그아웃도 Origin 확인');
// 톡에서 다른 기기를 모두 로그아웃하면 다른 기기의 쇼핑 쿠키도 끊는다
$k1 = $login('tok-jiyu')[2]['Set-Cookie'] ?? ''; $k1 = explode(';', $k1)[0]; $k2 = $login('tok-jiyu')[2]['Set-Cookie'] ?? ''; $k2 = explode(';', $k2)[0];
$check($r('GET', '/v1/rewards/summary', ['cookie' => $k1])[0] === 200 && $r('GET', '/v1/rewards/summary', ['cookie' => $k2])[0] === 200, '두 기기 모두 쇼핑 로그인');
$cut = $r('POST', '/v1/auth/logout', ['origin' => $origin, 'cookie' => $k2, 'content-type' => 'application/json'], '{"all":true}');
$check($cut[0] === 200 && ($cut[1]['cut'] ?? false) === true && $r('GET', '/v1/rewards/summary', ['cookie' => $k1])[0] === 401, '모두 로그아웃하면 다른 기기 쿠키도 끊김');
$check($r('POST', '/v1/auth/logout', ['origin' => $origin, 'content-type' => 'application/json'], '{"all":true}')[0] === 409, '쿠키 없이 모두 로그아웃은 성공으로 답하지 않음');
$k3 = explode(';', $login('tok-jiyu')[2]['Set-Cookie'] ?? '')[0];
$check($r('POST', '/v1/auth/logout', ['origin' => $origin, 'cookie' => $k3, 'content-type' => 'application/json', 'x-matrix-user' => $tokens['tok-minsu']], '{"all":true}')[0] === 409 && $r('GET', '/v1/rewards/summary', ['cookie' => $k3])[0] === 200, '다른 톡 계정의 쿠키면 끊지 않고 409');
$check($r('GET', '/v1/rewards/summary', ['cookie' => explode(';', $login('tok-jiyu')[2]['Set-Cookie'] ?? '')[0]])[0] === 200, '톡으로 다시 로그인하면 새 쿠키');

// 분당 제한
$codes = array_map(fn () => $login('tok-bad', null, ['x-test-ip' => 'mx-rate-' . $sfx])[0], range(1, 12));
$check(in_array(429, $codes, true), 'IP당 분당 10회 제한');

echo "matrix auth: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
