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
if (is_array($cfg)) try { $desk = Desk::read($cfg['handleDir'] ?? dirname(__DIR__, 3) . '/talk-handles'); $cfg['aiOff'] = !$desk['ai']; if (is_array($cfg['ai'] ?? null)) $cfg['ai'] = Desk::aiCfg($cfg['ai'], $desk['limits']); } catch (Throwable $e) { error_log('[talk-api] ai: ' . get_class($e)); $cfg['aiOff'] = true; }
$headers = ['content-type' => (string) ($_SERVER['CONTENT_TYPE'] ?? '')];
foreach ($_SERVER as $k => $v) if (str_starts_with($k, 'HTTP_')) $headers[strtolower(str_replace('_', '-', substr($k, 5)))] = (string) $v;
if (!isset($headers['authorization']) && function_exists('apache_request_headers')) {
    foreach (apache_request_headers() as $k => $v) if (strtolower($k) === 'authorization') $headers['authorization'] = (string) $v;
}
$body = (string) file_get_contents('php://input', false, null, 0, 20_000_001); $emit = null; $begun = false;
$line = static function (array $x): void { echo json_encode($x, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE), "\n"; @ob_flush(); flush(); };
// 화면이 이어서 받기를 원하면 답을 한 줄에 한 조각씩 보낸다. 첫 조각 전의 오류는 원래 상태 코드로 답한다
if (str_contains($headers['accept'] ?? '', 'application/x-ndjson')) {
    ignore_user_abort(true); // 끊긴 것을 직접 보고 AI를 멈춘 뒤 잠금을 푼다
    $emit = static function (string $d) use (&$begun, $line): bool {
        if (!$begun) { $begun = true; header('Content-Type: application/x-ndjson; charset=utf-8'); header('X-Accel-Buffering: no'); }
        $line(['delta' => $d]);
        return connection_aborted() === 0;
    };
}
$ai = is_array($cfg) && is_array($cfg['ai'] ?? null) ? $cfg['ai'] : [];
set_time_limit(max(1, min(300, (int) ($ai['timeout'] ?? 60))) + 30);
[$status, $res] = (new Ai(is_array($cfg) ? $cfg : []))->handle($_SERVER['REQUEST_METHOD'] ?? 'GET', $headers, $body, (string) ($_SERVER['REMOTE_ADDR'] ?? ''), $emit);
if ($begun) { $line(['done' => $status === 200] + $res); exit; }
http_response_code($status);
echo json_encode($res, JSON_UNESCAPED_UNICODE);
