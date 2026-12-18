<?php
declare(strict_types=1);
// 보안 보강 확인 (in-process). tests/run-api.sh가 DB를 준비한 뒤 실행.
require __DIR__ . '/../src/autoload.php';

use Kkb\App;
use Kkb\Auth\GuestCookieAuth;
use Kkb\Config;
use Kkb\Coupons\KgCouponClient;
use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Http\Request;
use Kkb\Services\ProductImage;

$db = new Db((string) getenv('KG_DB_DSN'), (string) getenv('KG_DB_USER'), (string) getenv('KG_DB_PASS'));
$cfg = Config::load($db);
$app = new App($db, new GuestCookieAuth($db, str_repeat('s', 40), 'https://kkakkaba.com', '/api', true), new KgCouponClient($db, 3), false, $cfg);
$fail = 0; $pass = 0;
$check = function (bool $ok, string $n) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $n\n"; } };

// 1) 매장 코드 무작위 대입: IP당 분당 10번 틀리면 429, 다른 IP는 영향 없음
$ip = 'sec-' . bin2hex(random_bytes(4));
$codes = array_map(fn () => $app->handle(new Request('GET', '/v1/owner', ['x-kg-store' => 'nostore:ABCDEFGHJK', 'x-test-ip' => $ip], ''))[0], range(1, 12));
$check(array_slice($codes, 0, 10) === array_fill(0, 10, 401) && $codes[10] === 429 && $codes[11] === 429, '매장 코드 10번 틀리면 잠김');
$check($app->handle(new Request('GET', '/v1/owner', ['x-kg-store' => 'nostore:ABCDEFGHJK', 'x-test-ip' => $ip . 'x'], ''))[0] === 401, '다른 IP는 그대로');

// 2) 사진: 파일은 작아도 픽셀이 너무 많으면 거절 (IHDR만 있는 PNG)
$chunk = fn (string $t, string $d) => pack('N', strlen($d)) . $t . $d . pack('N', crc32($t . $d));
$png = "\x89PNG\r\n\x1a\n" . $chunk('IHDR', pack('NNCCCCC', 6000, 6000, 8, 2, 0, 0, 0)) . $chunk('IEND', '');
try { ProductImage::decode('data:image/png;base64,' . base64_encode($png), $cfg); $check(false, '큰 픽셀 사진 거절'); }
catch (ApiError $e) { $check($e->codeName === 'INVALID_IMAGE', '큰 픽셀 사진 거절'); }

// 3) 본문 상한: 관리자만 5MB, 나머지 64KB
$check(Request::bodyLimit('/v1/admin/auctions/a1/photos') === 5_000_000 && Request::bodyLimit('/v1/rewards/exchanges') === 65_536, '본문 상한');

echo "security: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
