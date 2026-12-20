<?php
declare(strict_types=1);
// 서버 PC: C:\xampp\htdocs\kkakkabatalk.com\talk-api\my-care.php (Care.php, Desk.php, LocalHttp.php와 같은 폴더)
// 회원이 총괄 관리자에게 보내는 도움 요청, 가게 실적, 답장 조언 횟수. 설정은 my-admin.php와 같다.
require __DIR__ . '/Care.php';
$root = dirname(__DIR__, 3);
$cfgFile = getenv('TALK_API_CONFIG') ?: $root . '/talk-api-config.php';
$cfg = @is_file($cfgFile) ? require $cfgFile : [];
$cfg = ['synapse' => $cfg['synapse'] ?? 'http://127.0.0.1:18008', 'origin' => $cfg['origin'] ?? 'https://kkakkabatalk.com', 'dir' => $cfg['handleDir'] ?? $root . '/talk-handles'] + $cfg;
ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
$headers = [];
foreach ($_SERVER as $k => $v) if (str_starts_with($k, 'HTTP_')) $headers[strtolower(str_replace('_', '-', substr($k, 5)))] = (string) $v;
if (!isset($headers['authorization']) && function_exists('apache_request_headers')) { // Apache가 Authorization을 넘기지 않는 경우
    foreach (apache_request_headers() as $k => $v) if (strtolower($k) === 'authorization') $headers['authorization'] = (string) $v;
}
[$status, $res] = (new Care($cfg))->handle($_SERVER['REQUEST_METHOD'] ?? 'GET', $headers, (string) file_get_contents('php://input', false, null, 0, 6001), (string) ($_SERVER['REMOTE_ADDR'] ?? ''), time());
http_response_code($status);
echo json_encode($res, JSON_UNESCAPED_UNICODE);
