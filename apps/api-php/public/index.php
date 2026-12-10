<?php
declare(strict_types=1);

/**
 * 프런트 컨트롤러. kkakkaba.com/api/ 아래에 둔다 (.htaccess가 모든 요청을 여기로 보냄).
 * 설정은 환경변수로만 받는다 (DB 비밀번호를 파일·저장소에 두지 말 것):
 *   KG_DB_DSN   예) mysql:unix_socket=/run/mysqld/mysqld.sock;dbname=path2027;charset=utf8mb4
 *   KG_DB_USER, KG_DB_PASS
 *   KG_ENV      dev | staging | production (기본 production)
 *   KG_AUTH     dev(개발 토큰, KG_ENV=dev일 때만) | kakkaba(운영, 미구현 → 401)
 *   KG_COUPONS  mock | kakkaba (기본 mock, kakkaba는 미구현)
 *   KG_BASE_PATH 예) /api
 */
// 코드 위치: 저장소 그대로면 ../src, 서버에서는 웹 루트 밖 /kg-api (예: /www/api/index.php → /kg-api)
$root = getenv('KG_ROOT') ?: (is_dir(__DIR__ . '/../src') ? dirname(__DIR__) : dirname(__DIR__, 2) . '/kg-api');
require $root . '/src/autoload.php';
// 환경변수를 못 쓰는 호스팅이면 웹 루트 밖 config.php에서 읽는다 (저장소에 넣지 말 것)
if (is_file($root . '/config.php')) {
    foreach ((array) require $root . '/config.php' as $k => $v) if (getenv($k) === false) putenv("$k=$v");
}

use Kkb\App;
use Kkb\Auth\DevHeaderAuth;
use Kkb\Auth\KakkabaSessionAuth;
use Kkb\Config;
use Kkb\Coupons\MockCouponClient;
use Kkb\Db;
use Kkb\Http\Request;

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');
header('Referrer-Policy: no-referrer');
header("Content-Security-Policy: default-src 'none'; frame-ancestors 'none'");

$env = getenv('KG_ENV') ?: 'production';
ini_set('display_errors', '0');

try {
    $db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
} catch (Throwable) {
    error_log('[kg-api] DB 연결 실패');
    http_response_code(503);
    echo json_encode(['code' => 'DB_UNAVAILABLE', 'message' => '잠시 후 다시 시도하세요'], JSON_UNESCAPED_UNICODE);
    exit;
}

$auth = (getenv('KG_AUTH') === 'dev' && $env === 'dev') ? new DevHeaderAuth() : new KakkabaSessionAuth();
$mockCoupons = (getenv('KG_COUPONS') ?: 'mock') === 'mock';
$app = new App($db, $auth, new MockCouponClient($db), $mockCoupons, Config::load($db));

$req = Request::fromGlobals((string) (getenv('KG_BASE_PATH') ?: ''));
if (!in_array($req->method, ['GET', 'POST'], true)) {
    http_response_code(405);
    echo json_encode(['code' => 'METHOD_NOT_ALLOWED', 'message' => '허용되지 않는 요청이에요'], JSON_UNESCAPED_UNICODE);
    exit;
}
$res = $app->handle($req);
http_response_code($res[0]);
foreach ($res[2] ?? [] as $k => $v) header("$k: $v");
echo json_encode($res[1], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
