<?php
declare(strict_types=1);
// 서버 PC: C:\xampp\htdocs\kkakkabatalk.com\talk-api\app-info.php (Desk.php, LocalHttp.php와 같은 폴더)
// 총괄 관리자가 정한 공지와 정책. 누구나 볼 수 있는 것만 준다. 설정 파일이 없어도 동작한다.
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
ini_set('display_errors', '0');
require __DIR__ . '/Desk.php';
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') { http_response_code(405); exit; }
try {
    $root = dirname(__DIR__, 3);
    $cfgFile = getenv('TALK_API_CONFIG') ?: $root . '/talk-api-config.php';
    $cfg = @is_file($cfgFile) ? require $cfgFile : [];
    $out = json_encode(Desk::open($cfg['handleDir'] ?? $root . '/talk-handles'), JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
    header('Cache-Control: no-cache');
    echo $out;
} catch (Throwable $t) {
    error_log('[talk-api] app-info 실패: ' . get_class($t));
    http_response_code(503); header('Cache-Control: no-store');
    echo '{"code":"SERVER_ERROR","message":"잠시 후 다시 시도하세요"}';
}
