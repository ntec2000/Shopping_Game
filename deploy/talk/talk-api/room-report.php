<?php
declare(strict_types=1);
// 서버 PC: C:\xampp\htdocs\kkakkabatalk.com\talk-api\room-report.php (RoomReport.php, LocalHttp.php와 같은 폴더)
// 설정은 웹 루트 밖 C:\xampp\talk-api-config.php (talk-api-config.example.php 참고). 저장소에 넣지 않는다.
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
ini_set('display_errors', '0');
require __DIR__ . '/RoomReport.php';
$cfgFile = getenv('TALK_API_CONFIG') ?: dirname(__DIR__, 3) . '/talk-api-config.php';
$cfg = @is_file($cfgFile) ? require $cfgFile : null;
if (!is_array($cfg) || strlen((string) ($cfg['adminToken'] ?? '')) < 10 || empty($cfg['talkAdmin']['dir'])) {
    http_response_code(503);
    echo json_encode(['code' => 'DISABLED', 'message' => '아직 설정되지 않았어요'], JSON_UNESCAPED_UNICODE);
    exit;
}
$headers = [];
foreach ($_SERVER as $k => $v) if (str_starts_with($k, 'HTTP_')) $headers[strtolower(str_replace('_', '-', substr($k, 5)))] = (string) $v;
if (!isset($headers['authorization']) && function_exists('apache_request_headers')) { // Apache가 Authorization을 넘기지 않는 경우
    foreach (apache_request_headers() as $k => $v) if (strtolower($k) === 'authorization') $headers['authorization'] = (string) $v;
}
[$status, $res] = (new RoomReport($cfg))->handle($_SERVER['REQUEST_METHOD'] ?? 'GET', $headers, (string) file_get_contents('php://input', false, null, 0, 4096), (string) ($_SERVER['REMOTE_ADDR'] ?? ''));
http_response_code($status);
echo json_encode($res, JSON_UNESCAPED_UNICODE);
