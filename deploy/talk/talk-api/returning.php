<?php
declare(strict_types=1);
// 서버 PC: talk-api\returning.php. 같은 PC의 쇼핑 서버만 묻는다: "이 톡 계정은 탈퇴 기록이 남은 이름·번호로 다시 가입했나?"
// 설정 talk-api-config.php의 returning: ['on' => false, 'days' => 365, 'secret' => '설치할 때 무작위로 만든 값']. 저장소에 넣지 않는다.
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
ini_set('display_errors', '0');
require __DIR__ . '/Person.php';
$cfgFile = getenv('TALK_API_CONFIG') ?: dirname(__DIR__, 3) . '/talk-api-config.php';
$cfg = @is_file($cfgFile) ? require $cfgFile : null;
$say = function (int $status, array $body): never { http_response_code($status); echo json_encode($body, JSON_UNESCAPED_UNICODE); exit; };
$secret = is_array($cfg) ? (string) ($cfg['returning']['secret'] ?? '') : '';
if (!is_array($cfg) || ($cfg['returning']['on'] ?? false) !== true || strlen($secret) < 32) $say(503, ['code' => 'DISABLED']);
if (!in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1', '::1'], true) || ($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') $say(403, ['code' => 'FORBIDDEN']);
$auth = (string) ($_SERVER['HTTP_AUTHORIZATION'] ?? (function_exists('apache_request_headers') ? (array_change_key_case(apache_request_headers())['authorization'] ?? '') : ''));
if (!hash_equals("Bearer $secret", $auth)) $say(401, ['code' => 'UNAUTHORIZED']);
$user = json_decode((string) file_get_contents('php://input', false, null, 0, 1024), true)['user'] ?? null;
if (!is_string($user) || preg_match('/^@[^:\s]{1,255}:[^\s]{1,255}$/D', $user) !== 1) $say(400, ['code' => 'BAD_USER']);
$say(200, ['back' => Person::isBack((string) $cfg['dir'], $user)]);
