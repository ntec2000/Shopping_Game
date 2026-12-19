<?php
declare(strict_types=1);
require_once __DIR__ . '/AiHandler.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
ini_set('display_errors', '0');
$cfgFile = getenv('TALK_API_CONFIG') ?: dirname(__DIR__, 3) . '/talk-api-config.php';
$cfg = is_file($cfgFile) ? require $cfgFile : [];
$headers = [];
foreach ($_SERVER as $k => $v) if (str_starts_with($k, 'HTTP_')) $headers[strtolower(str_replace('_', '-', substr($k, 5)))] = (string) $v;
if (!isset($headers['authorization']) && function_exists('apache_request_headers')) {
    foreach (apache_request_headers() as $k => $v) if (strtolower($k) === 'authorization') $headers['authorization'] = (string) $v;
}
[$status, $res] = (new Ai(is_array($cfg) ? $cfg : []))->handle($_SERVER['REQUEST_METHOD'] ?? 'GET', $headers, (string) file_get_contents('php://input', false, null, 0, 1_000_001), (string) ($_SERVER['REMOTE_ADDR'] ?? ''));
http_response_code($status);
echo json_encode($res, JSON_UNESCAPED_UNICODE);
