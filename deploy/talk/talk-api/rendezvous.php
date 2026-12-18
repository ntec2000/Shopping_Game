<?php
declare(strict_types=1);
// 서버 PC: talk-api/rendezvous.php (Rendezvous.php와 같은 폴더). 설정은 talk-api-config.php의 'rendezvous' 칸.
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
ini_set('display_errors', '0');
require __DIR__ . '/Rendezvous.php';
$cfgFile = getenv('TALK_API_CONFIG') ?: dirname(__DIR__, 3) . '/talk-api-config.php';
$cfg = @is_file($cfgFile) ? require $cfgFile : null;
$rc = is_array($cfg) ? ($cfg['rendezvous'] ?? null) : null;
if (!is_array($rc) || empty($rc['dir']) || empty($rc['origin'])) { http_response_code(503); echo '{"code":"DISABLED"}'; exit; }
$origin = (string) ($_SERVER['HTTP_ORIGIN'] ?? '');
if ($origin === $rc['origin']) { header('Access-Control-Allow-Origin: ' . $origin); header('Vary: Origin'); }
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') { header('Access-Control-Allow-Methods: GET, POST'); header('Access-Control-Allow-Headers: Content-Type'); http_response_code(204); exit; }
[$status, $res] = (new Rendezvous($rc))->handle($_SERVER['REQUEST_METHOD'] ?? 'GET', (string) ($_SERVER['QUERY_STRING'] ?? ''),
    (string) file_get_contents('php://input', false, null, 0, 4096), (string) ($_SERVER['REMOTE_ADDR'] ?? ''), $origin);
http_response_code($status);
echo json_encode($res, JSON_UNESCAPED_UNICODE);
