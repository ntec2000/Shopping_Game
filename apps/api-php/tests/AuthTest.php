<?php
declare(strict_types=1);
// 게스트 쿠키 인증 (in-process). tests/run-api.sh가 DB를 준비한 뒤 실행.
require __DIR__ . '/../src/autoload.php';

use Kkb\App;
use Kkb\Auth\GuestCookieAuth;
use Kkb\Config;
use Kkb\Coupons\KgCouponClient;
use Kkb\Db;
use Kkb\Http\Request;

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$origin = 'https://kkakkaba.com';
$app = new App($db, new GuestCookieAuth($db, str_repeat('s', 40), $origin, '/api', true), new KgCouponClient($db, 3), false, Config::load($db));
$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };
$r = fn (string $m, string $p, array $h = [], string $b = '') => $app->handle(new Request($m, $p, $h, $b));

$check($r('POST', '/v1/auth/guest')[0] === 403, 'Origin 없으면 계정 발급 거부');
[$c, $body, $hdr] = $r('POST', '/v1/auth/guest', ['origin' => $origin, 'x-test-ip' => '1.1.1.1']);
$check($c === 200 && str_contains($hdr['Set-Cookie'], 'HttpOnly') && str_contains($hdr['Set-Cookie'], 'Secure') && str_contains($hdr['Set-Cookie'], 'SameSite=Lax'), '게스트 발급 + 안전한 쿠키');
preg_match('/kg_sid=([^;]+)/', $hdr['Set-Cookie'], $m);
$cookie = 'kg_sid=' . $m[1];
$check($r('GET', '/v1/rewards/summary', ['cookie' => $cookie])[1]['coupons'] === 3, '쿠키로 조회, 환영 할인권 3장');
$check($r('GET', '/v1/rewards/summary', ['cookie' => $cookie . 'x'])[0] === 401, '위조 쿠키 401');
$check($r('POST', '/v1/rewards/attendance/claim', ['cookie' => $cookie, 'idempotency-key' => 'abcdefgh1'])[0] === 403, 'POST Origin 없으면 403 (CSRF)');
$check($r('POST', '/v1/rewards/attendance/claim', ['cookie' => $cookie, 'origin' => 'https://evil.example', 'idempotency-key' => 'abcdefgh2'])[0] === 403, '다른 Origin 403');
$check($r('POST', '/v1/rewards/attendance/claim', ['cookie' => $cookie, 'origin' => $origin, 'idempotency-key' => 'abcdefgh3'])[0] === 200, '정상 Origin 200');
$check($r('POST', '/v1/rewards/timer/start', ['cookie' => $cookie, 'origin' => 'https://www.kkakkaba.com', 'idempotency-key' => 'abcdefgh4'])[0] !== 403, 'www Origin 허용');
$check($r('POST', '/v1/rewards/timer/start', ['cookie' => $cookie, 'origin' => 'https://www.kkakkaba.com.evil.example', 'idempotency-key' => 'abcdefgh5'])[0] === 403, '비슷한 가짜 Origin 403');
$db->run('UPDATE kg_accounts SET token_version = token_version + 1 WHERE user_id = ?', [$body['userId']]);
$check($r('GET', '/v1/rewards/summary', ['cookie' => $cookie])[0] === 401, 'token_version 올리면 쿠키 무효');
$codes = array_map(fn () => $r('POST', '/v1/auth/guest', ['origin' => $origin, 'x-test-ip' => '2.2.2.2'])[0], range(1, 11)); // 한도 5회: 분이 바뀌는 순간에 걸려도 한쪽은 6회 이상
$check(in_array(429, $codes, true), '계정 발급 IP당 분당 제한');
[$c, $e] = $r('POST', '/v1/rewards/exchanges', ['cookie' => 'x'], '{}');
echo "auth: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
