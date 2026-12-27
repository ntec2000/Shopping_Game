<?php
declare(strict_types=1);
// 서버 PC: talk-api\passkey-api.php (Passkey.php와 같은 폴더. 윈도는 대소문자를 가리지 않아 이름을 passkey.php로 하면 안 된다). 설정 talk-api-config.php의 passkey: on이 true일 때만 동작한다(기본 꺼짐).
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
ini_set('display_errors', '0');
require __DIR__ . '/Passkey.php';
$cfgFile = getenv('TALK_API_CONFIG') ?: dirname(__DIR__, 3) . '/talk-api-config.php';
$cfg = @is_file($cfgFile) ? require $cfgFile : null;
if (!is_array($cfg) || strlen((string) ($cfg['adminToken'] ?? '')) < 10) {
    http_response_code(503);
    echo json_encode(['code' => 'DISABLED', 'message' => '업데이트 중이에요'], JSON_UNESCAPED_UNICODE);
    exit;
}
$headers = [];
foreach ($_SERVER as $k => $v) if (str_starts_with($k, 'HTTP_')) $headers[strtolower(str_replace('_', '-', substr($k, 5)))] = (string) $v;
if (!isset($headers['authorization']) && function_exists('apache_request_headers')) {
    foreach (apache_request_headers() as $k => $v) if (strtolower($k) === 'authorization') $headers['authorization'] = (string) $v;
}
[$status, $res] = (new Passkey($cfg))->handle($_SERVER['REQUEST_METHOD'] ?? 'GET', $headers, (string) file_get_contents('php://input', false, null, 0, 16_385), (string) ($_SERVER['REMOTE_ADDR'] ?? ''), time());
http_response_code($status);
echo json_encode($res, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
