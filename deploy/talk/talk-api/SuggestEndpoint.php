<?php
declare(strict_types=1);
require_once __DIR__ . '/Suggest.php';

function suggestEndpoint(string $kind): void
{
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    ini_set('display_errors', '0');
    $cfgFile = getenv('TALK_API_CONFIG') ?: dirname(__DIR__, 3) . '/talk-api-config.php';
    $cfg = @is_file($cfgFile) ? require $cfgFile : null;
    if (!is_array($cfg) || strlen((string) ($cfg['adminToken'] ?? '')) < 10) {
        http_response_code(503);
        echo json_encode(['code' => 'DISABLED', 'message' => '아직 설정하지 않았어요'], JSON_UNESCAPED_UNICODE);
        return;
    }
    $headers = [];
    foreach ($_SERVER as $k => $v) if (str_starts_with($k, 'HTTP_')) $headers[strtolower(str_replace('_', '-', substr($k, 5)))] = (string) $v;
    if (!isset($headers['authorization']) && function_exists('apache_request_headers')) {
        foreach (apache_request_headers() as $k => $v) if (strtolower($k) === 'authorization') $headers['authorization'] = (string) $v;
    }
    $post = ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST';
    $body = $kind === 'suggest' || ($kind === 'members' && $post) ? (string) file_get_contents('php://input', false, null, 0, 16001) : ($kind === 'members' ? substr((string) ($_GET['from'] ?? '0'), 0, 8) : '');
    [$status, $res] = (new Suggest($cfg))->handle($kind, $_SERVER['REQUEST_METHOD'] ?? 'GET', $headers, $body, time());
    http_response_code($status);
    echo json_encode($res, JSON_UNESCAPED_UNICODE);
}
