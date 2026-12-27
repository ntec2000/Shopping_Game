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
$body = (string) file_get_contents('php://input', false, null, 0, 16385);
[$status, $res] = (new TalkAdmin(is_array($cfg) ? $cfg : []))->handle($_SERVER['REQUEST_METHOD'] ?? 'GET', $headers, $body);
if ($status === 200 && (($b = json_decode($body, true))['action'] ?? null) === 'sanction' && $b['kind'] !== 'mute') { // 초대 코드(Invites.php)로 정지가 풀리지 않게 함께 적는다
    require_once __DIR__ . '/Desk.php';
    try { Desk::edit($cfg['handleDir'] ?? dirname(__DIR__, 3) . '/talk-handles', function (array $x) use ($b) { unset($x['stopped'][$b['userId']]); if ($b['kind'] === 'suspend') $x['stopped'][$b['userId']] = time(); return $x; }); }
    catch (Throwable $e) { error_log('[talk-api] talk-admin 기록 실패: ' . get_class($e)); }
}
http_response_code($status);
echo json_encode($res, JSON_UNESCAPED_UNICODE);
