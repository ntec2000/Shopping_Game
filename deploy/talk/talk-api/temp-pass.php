<?php
declare(strict_types=1);
// 서버 PC: C:\xampp\htdocs\kkakkabatalk.com\talk-api\temp-pass.php (TempPass.php와 같은 폴더)
// 관리자가 만든 임시 번호로 새 비밀번호 정하기. 설정 tempPass.on이 true일 때만 동작한다(처음에는 꺼 둔다).
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
ini_set('display_errors', '0');
require __DIR__ . '/TempPass.php';
$root = dirname(__DIR__, 3);
$cfgFile = getenv('TALK_API_CONFIG') ?: $root . '/talk-api-config.php';
$cfg = @is_file($cfgFile) ? require $cfgFile : [];
$cfg = ['synapse' => $cfg['synapse'] ?? 'http://127.0.0.1:18008', 'origin' => $cfg['origin'] ?? 'https://kkakkabatalk.com', 'serverName' => $cfg['serverName'] ?? 'kkakkabatalk.com', 'dir' => $cfg['handleDir'] ?? $root . '/talk-handles'] + $cfg;
$headers = [];
foreach ($_SERVER as $k => $v) if (str_starts_with($k, 'HTTP_')) $headers[strtolower(str_replace('_', '-', substr($k, 5)))] = (string) $v;
if (!isset($headers['authorization']) && function_exists('apache_request_headers')) { // Apache가 Authorization을 넘기지 않는 경우
    foreach (apache_request_headers() as $k => $v) if (strtolower($k) === 'authorization') $headers['authorization'] = (string) $v;
}
[$status, $res] = TempPass::gate($cfg, $_SERVER['REQUEST_METHOD'] ?? 'GET', $headers, (string) file_get_contents('php://input', false, null, 0, 2049), (string) ($_SERVER['REMOTE_ADDR'] ?? ''), time());
http_response_code($status);
echo json_encode($res, JSON_UNESCAPED_UNICODE);
