<?php
declare(strict_types=1);
// 서버 PC: C:\xampp\htdocs\kkakkabatalk.com\talk-api\link-card.php (LinkCard.php, LocalHttp.php와 같은 폴더)
// 설정은 웹 루트 밖 C:\xampp\talk-api-config.php (talk-api-config.example.php 참고). 저장소에 넣지 않는다.
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
ini_set('display_errors', '0');
require __DIR__ . '/LinkCard.php';
$cfgFile = getenv('TALK_API_CONFIG') ?: dirname(__DIR__, 3) . '/talk-api-config.php';
$cfg = @is_file($cfgFile) ? require $cfgFile : null;
if (!is_array($cfg) || ($cfg['rateDir'] ?? '') === '') {
    http_response_code(503);
    echo json_encode(['code' => 'DISABLED', 'message' => '아직 설정되지 않았어요'], JSON_UNESCAPED_UNICODE);
    exit;
}
$headers = [];
foreach ($_SERVER as $k => $v) if (str_starts_with($k, 'HTTP_')) $headers[strtolower(str_replace('_', '-', substr($k, 5)))] = (string) $v;
if (!isset($headers['authorization']) && function_exists('apache_request_headers')) { // Apache가 Authorization을 넘기지 않는 경우
    foreach (apache_request_headers() as $k => $v) if (strtolower($k) === 'authorization') $headers['authorization'] = (string) $v;
}
try {
    [$status, $res] = (new LinkCard($cfg, sys_get_temp_dir() . '/kkakkabatalk-link'))->handle($_SERVER['REQUEST_METHOD'] ?? 'GET', $headers, (string) file_get_contents('php://input', false, null, 0, 5000), time());
} catch (Throwable $t) {
    error_log('[talk-api] link 실패: ' . get_class($t)); // 주소와 회원은 적지 않는다
    [$status, $res] = [503, ['code' => 'UNAVAILABLE', 'message' => '링크 그림을 불러오지 못했어요']];
}
http_response_code($status);
echo json_encode($res, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
