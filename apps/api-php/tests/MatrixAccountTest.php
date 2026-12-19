<?php
declare(strict_types=1);
// 전용 임시 DB만 사용한다. 33317 포트의 로컬 시험 DB가 없으면 실패한다.
require __DIR__ . '/../src/autoload.php';
use Kkb\Db;
use Kkb\Auth\GuestCookieAuth;
use Kkb\Auth\MatrixOpenId;
use Kkb\Http\Request;
use Kkb\Http\ApiError;

$db = new Db('mysql:host=127.0.0.1;port=33317;charset=utf8mb4', 'root', '');
$name = 'matrix_test_' . bin2hex(random_bytes(4));
$db->pdo->exec("CREATE DATABASE `$name`");
$db->pdo->exec("USE `$name`");
$n = 0;
$check = static function (bool $ok, string $label) use (&$n): void { if (!$ok) throw new RuntimeException($label); $n++; };
try {
    $db->pdo->exec(file_get_contents(__DIR__ . '/../../../db/mariadb/0001_game_rewards.sql'));
    $db->pdo->exec(file_get_contents(__DIR__ . '/../../../db/mariadb/0027_matrix_accounts.sql'));
    $db->pdo->exec(file_get_contents(__DIR__ . '/../../../db/mariadb/0027_matrix_accounts.sql'));
    $auth = new GuestCookieAuth($db, str_repeat('x', 64), 'https://shop.example.org', '/api', true, true);
    $req = fn (string $key, string $token = 'proof-a', string $origin = 'https://shop.example.org') => new Request('POST', '/v1/auth/matrix', ['origin' => $origin, 'idempotency-key' => $key], json_encode(['matrix_server_name' => 'chat.example.org', 'token_type' => 'Bearer', 'access_token' => $token]));
    $cfg = \Kkb\Config::load($db);
    $app = new \Kkb\App($db, $auth, new \Kkb\Coupons\KgCouponClient($db, 0), false, $cfg);
    $app->matrixOpenId = new MatrixOpenId('chat.example.org', 'https://matrix.example.org', static fn ($token) => ['sub' => $token === 'proof-b' ? '@bob:chat.example.org' : '@alice:chat.example.org']);
    $a = $app->handle($req('request-0001'));
    $check($a[0] === 200, '첫 계정 연결');
    $check($a[1]['guestBalanceTransferred'] === false, '잔액 자동 이전 없음');
    $again = $app->handle($req('request-0001'));
    $check($again[0] === 200 && $again[1]['userId'] === $a[1]['userId'], '재전송 계정 일치');
    $check($app->handle($req('request-0002'))[0] === 409, '같은 토큰 다른 키 거절');
    $check($app->handle($req('request-0001', 'new-proof'))[0] === 409, '같은 키 다른 토큰 거절');
    $check($app->handle($req('request-0003', 'proof-b', 'https://evil.example'))[0] === 403, '다른 Origin 거절');
    $check($app->handle($req('bad'))[0] === 422, '잘못된 요청 키 거절');
    $b = $app->handle($req('request-0003', 'proof-b'));
    $check($b[0] === 200 && $a[1]['userId'] !== $b[1]['userId'], '다른 회원 계정 분리');
    $cookie = explode(';', $a[2]['Set-Cookie'])[0];
    $good = new Request('GET', '/v1/rewards/summary', ['cookie' => $cookie, 'x-matrix-user' => '@alice:chat.example.org'], '');
    $check($auth->userId($good) === $a[1]['userId'], '쿠키와 톡 계정 일치');
    foreach ([[], ['x-matrix-user' => '@bob:chat.example.org']] as $headers) {
        try { $auth->userId(new Request('GET', '/', ['cookie' => $cookie] + $headers, '')); $check(false, '누락/다른 계정 거절'); }
        catch (ApiError $e) { $check($e->status === 401, '누락/다른 계정 거절'); }
    }
    $out = new Request('POST', '/v1/auth/logout', ['cookie' => $cookie, 'origin' => 'https://shop.example.org', 'x-matrix-user' => '@alice:chat.example.org'], '');
    $check(str_contains($auth->logout($out), 'Max-Age=0'), '로그아웃 쿠키 삭제');
    try { $auth->userId($good); $check(false, '이전 쿠키 무효'); } catch (ApiError $e) { $check($e->status === 401, '이전 쿠키 무효'); }
    $check((int) $db->one('SELECT COUNT(*) AS n FROM kg_matrix_accounts')['n'] === 2, '중복 계정 없음');
    echo "Matrix account DB: $n checks passed\n";
} finally {
    $db->pdo->exec("DROP DATABASE `$name`");
}
