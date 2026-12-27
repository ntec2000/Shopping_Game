<?php
declare(strict_types=1);
// 서버 PC: talk-api/address.php (AddressSearch.php, LocalHttp.php와 같은 폴더). 승인키는 talk-api-config.php의 'jusoKey'
require __DIR__ . '/AddressSearch.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
ini_set('display_errors', '0');
$cfgFile = getenv('TALK_API_CONFIG') ?: dirname(__DIR__, 3) . '/talk-api-config.php';
$cfg = @is_file($cfgFile) ? require $cfgFile : null;
if (!is_array($cfg)) { http_response_code(503); echo '{"code":"DISABLED"}'; exit; }
$headers = [];
foreach ($_SERVER as $k => $v) if (str_starts_with($k, 'HTTP_')) $headers[strtolower(str_replace('_', '-', substr($k, 5)))] = (string) $v;
if (!isset($headers['authorization']) && function_exists('apache_request_headers')) {
    foreach (apache_request_headers() as $k => $v) if (strtolower($k) === 'authorization') $headers['authorization'] = (string) $v;
}
$q = $_GET['q'] ?? '';
[$status, $res] = (new AddressSearch($cfg))->handle($_SERVER['REQUEST_METHOD'] ?? 'GET', $headers, is_string($q) ? substr($q, 0, 200) : '', time());
http_response_code($status);
echo json_encode($res, JSON_UNESCAPED_UNICODE);
