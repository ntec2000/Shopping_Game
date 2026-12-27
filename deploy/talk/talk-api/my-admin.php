<?php
declare(strict_types=1);
// 서버 PC: C:\xampp\htdocs\kkakkabatalk.com\talk-api\my-admin.php
// 첫 총관리자는 서버 PC에서만 정한다: C:\xampp\php\php.exe my-admin.php owner 아이디 (다시 실행하면 총관리자가 바뀐다)
// 명단은 아이디와 같은 폴더 C:\xampp\talk-handles의 admins.json에 저장한다(백업 대상).
require __DIR__ . '/Admins.php';
$root = dirname(__DIR__, 3);
$cfgFile = getenv('TALK_API_CONFIG') ?: $root . '/talk-api-config.php';
$cfg = @is_file($cfgFile) ? require $cfgFile : [];
$cfg = ['synapse' => $cfg['synapse'] ?? 'http://127.0.0.1:18008', 'origin' => $cfg['origin'] ?? 'https://kkakkabatalk.com', 'serverName' => $cfg['serverName'] ?? 'kkakkabatalk.com', 'dir' => $cfg['handleDir'] ?? $root . '/talk-handles'] + $cfg;
if (PHP_SAPI === 'cli') {
    // 작업 스케줄러: 하루 한 번(낮) C:\xampp\php\php.exe my-admin.php nudge
    if ($argc === 2 && $argv[1] === 'nudge') { try { echo (new Admins($cfg))->autoNudge(time()) . "\n"; exit(0); } catch (Throwable $e) { fwrite(STDERR, get_class($e) . "\n"); exit(1); } }
    if ($argc !== 3 || !in_array($argv[1], ['owner', '2fa-off'], true)) { fwrite(STDERR, "php my-admin.php owner 아이디\nphp my-admin.php 2fa-off 아이디\n"); exit(2); }
    try { $a = new Admins($cfg); echo $argv[1] === 'owner' ? '총관리자: ' . $a->setOwner($argv[2], time()) . "\n" : '2단계 인증을 껐습니다: ' . $a->dropTwoStep($argv[2], time()) . "\n"; } catch (Throwable $e) { fwrite(STDERR, ($e instanceof DomainException ? $e->getMessage() : '저장하지 못했습니다: ' . get_class($e)) . "\n"); exit(1); }
    exit;
}
ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
$headers = [];
foreach ($_SERVER as $k => $v) if (str_starts_with($k, 'HTTP_')) $headers[strtolower(str_replace('_', '-', substr($k, 5)))] = (string) $v;
if (!isset($headers['authorization']) && function_exists('apache_request_headers')) { // Apache가 Authorization을 넘기지 않는 경우
    foreach (apache_request_headers() as $k => $v) if (strtolower($k) === 'authorization') $headers['authorization'] = (string) $v;
}
[$status, $res] = (new Admins($cfg))->handle($_SERVER['REQUEST_METHOD'] ?? 'GET', $headers, (string) file_get_contents('php://input', false, null, 0, 6001), (string) ($_SERVER['REMOTE_ADDR'] ?? ''), time());
http_response_code($status);
echo json_encode($res, JSON_UNESCAPED_UNICODE);
