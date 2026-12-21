<?php
declare(strict_types=1);
require __DIR__ . '/../src/autoload.php';

use Kkb\App;
use Kkb\Auth\GuestCookieAuth;
use Kkb\Config;
use Kkb\Coupons\KgCouponClient;
use Kkb\Db;
use Kkb\Http\Request;

$db = (new ReflectionClass(Db::class))->newInstanceWithoutConstructor();
$dsn = getenv('KG_GATE_TEST_DSN') ?: 'sqlite::memory:';
$pdo = new PDO($dsn, getenv('KG_GATE_TEST_USER') ?: null, getenv('KG_GATE_TEST_PASS') ?: null, [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE=>PDO::FETCH_ASSOC]);
$pdo->exec('CREATE TABLE kg_accounts (user_id VARCHAR(255) PRIMARY KEY, token_version INTEGER NOT NULL)');
$pdo->exec('CREATE TABLE kg_matrix_accounts (matrix_user_id VARCHAR(255) PRIMARY KEY, user_id VARCHAR(255) NOT NULL)');
$pdo->exec("INSERT INTO kg_accounts VALUES ('guest', 1), ('linked', 1)");
$pdo->exec("INSERT INTO kg_matrix_accounts VALUES ('@linked:example.test', 'linked')");
(fn ($value) => $this->pdo = $value)->call($db, $pdo);
$auth = new GuestCookieAuth($db, str_repeat('s', 40), 'https://example.test', '/api', true);
$app = new App($db, $auth, new KgCouponClient($db), false, Config::defaults());
$request = static fn (string $method, string $path, array $headers = []) => new Request($method, $path, $headers, '');
$cookie = static fn (string $value) => explode(';', $value)[0];
$guest = ['cookie'=>$cookie($auth->cookieFor('guest'))];
$linked = ['cookie'=>$cookie($auth->cookieFor('linked'))];
$check = static function (bool $ok, string $name): void { if (!$ok) throw new RuntimeException($name); };

$check($app->handle($request('GET', '/v1/features'))[0] === 200, '기존 공개 모드 유지');
$app->requireTalkLogin = true;
foreach (['/v1/features', '/v1/stores', '/v1/news', '/v1/feed/live', '/v1/ctx/catalog', '/v1/rewards/summary'] as $path) {
    $response = $app->handle($request('GET', $path));
    $check($response[0] === 401 && ($response[2]['Cache-Control'] ?? '') === 'private, no-store', "$path 비로그인 차단");
}
$check($app->handle($request('POST', '/v1/auth/guest', $linked))[0] === 401, '게스트 발급 차단');
$check($app->handle($request('GET', '/v1/features', $guest))[0] === 401, '기존 게스트 쿠키 차단');
$response = $app->handle($request('GET', '/v1/features', $linked));
$check($response[0] === 200 && $response[2]['Cache-Control'] === 'private, no-store', '연결된 계정 허용 및 공유 캐시 금지');
$check($app->handle($request('GET', '/v1/features', $linked + ['x-matrix-user'=>'@other:example.test']))[0] === 401, '다른 톡 계정 차단');
$method = new ReflectionMethod(App::class, 'requireTalkSession');
foreach ([['POST','/v1/auth/matrix'], ['POST','/v1/auth/logout'], ['POST','/v1/link/claim'], ['GET','/v1/admin/me'], ['GET','/v1/owner/store']] as [$verb, $path]) {
    $method->invoke($app, $request($verb, $path)); // 해당 경로의 별도 인증을 우회한다는 뜻은 아니다.
}
echo "Talk login gate: 16 checks passed\n";
