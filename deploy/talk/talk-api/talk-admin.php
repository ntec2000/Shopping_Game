<?php
declare(strict_types=1);
require_once __DIR__ . '/TalkAdmin.php';
// 서버 간 전용: CORS 응답 헤더를 추가하지 않는다.
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
ini_set('display_errors', '0');
$cfgFile = getenv('TALK_API_CONFIG') ?: dirname(__DIR__, 3) . '/talk-api-config.php';
$cfg = is_file($cfgFile) ? require $cfgFile : [];
$headers = [];
foreach ($_SERVER as $k => $v) if (str_starts_with($k, 'HTTP_')) $headers[strtolower(str_replace('_', '-', substr($k, 5)))] = (string) $v;
[$status, $res] = (new TalkAdmin(is_array($cfg) ? $cfg : []))->handle($_SERVER['REQUEST_METHOD'] ?? 'GET', $headers, (string) file_get_contents('php://input', false, null, 0, 16385));
http_response_code($status);
echo json_encode($res, JSON_UNESCAPED_UNICODE);
