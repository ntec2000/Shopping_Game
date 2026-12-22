<?php
declare(strict_types=1);
require_once __DIR__ . '/AiHandler.php';
require_once __DIR__ . '/Desk.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
ini_set('display_errors', '0');
$cfgFile = getenv('TALK_API_CONFIG') ?: dirname(__DIR__, 3) . '/talk-api-config.php';
$cfg = is_file($cfgFile) ? require $cfgFile : [];
// 총관리자가 AI를 끄면 바로 멈춘다. 정한 것을 읽지 못해도 멈춘다
if (is_array($cfg)) try { $cfg['aiOff'] = !Desk::read($cfg['handleDir'] ?? dirname(__DIR__, 3) . '/talk-handles')['ai']; } catch (Throwable $e) { error_log('[talk-api] ai: ' . get_class($e)); $cfg['aiOff'] = true; }
$headers = ['content-type' => (string) ($_SERVER['CONTENT_TYPE'] ?? '')];
foreach ($_SERVER as $k => $v) if (str_starts_with($k, 'HTTP_')) $headers[strtolower(str_replace('_', '-', substr($k, 5)))] = (string) $v;
if (!isset($headers['authorization']) && function_exists('apache_request_headers')) {
    foreach (apache_request_headers() as $k => $v) if (strtolower($k) === 'authorization') $headers['authorization'] = (string) $v;
}
// 첫 조각 전까지는 인증 실패와 횟수 제한을 원래 HTTP 상태로 돌려준다.
$started = false;
$emit = null;
if (in_array('application/x-ndjson', array_map('trim', explode(',', $headers['accept'] ?? '')), true)) {
    $emit = static function (string $piece) use (&$started): void {
        if (!$started) {
            header('Content-Type: application/x-ndjson; charset=utf-8');
            header('X-Accel-Buffering: no');
            $started = true;
        }
        echo json_encode(['delta'=>$piece], JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR), "\n";
        if (ob_get_level()) @ob_flush();
        flush();
    };
}
[$status, $res] = (new Ai(is_array($cfg) ? $cfg : []))->handle($_SERVER['REQUEST_METHOD'] ?? 'GET', $headers, (string) file_get_contents('php://input', false, null, 0, 20_000_001), (string) ($_SERVER['REMOTE_ADDR'] ?? ''), $emit);
if ($started) {
    echo json_encode($status === 200 ? ['done'=>true] : ['done'=>false,'code'=>'AI_UNAVAILABLE']), "\n";
    exit;
}
http_response_code($status);
echo json_encode($res, JSON_UNESCAPED_UNICODE);
