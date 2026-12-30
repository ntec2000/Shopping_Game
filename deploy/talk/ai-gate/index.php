<?php
declare(strict_types=1);
/**
 * 사무실 PC에 두는 AI 문지기. 카페24 서버가 https로 부르면 열쇠를 확인하고 이 PC의 Ollama에만 넘긴다.
 * Ollama는 그대로 127.0.0.1에만 열어 둔다. 받은 글과 답은 저장하지 않는다. 설치는 docs/카페24_이전_안내.md
 */
ini_set('display_errors', '0');
header('Cache-Control: no-store'); header('X-Content-Type-Options: nosniff'); header('Content-Type: application/json; charset=utf-8');
$no = static function (int $s, string $code): never { http_response_code($s); exit(json_encode(['error' => $code])); };
$file = getenv('KKB_AI_GATE_CONFIG') ?: 'C:/xampp/ai-gate-config.php'; // 웹 폴더 밖
$cfg = is_file($file) ? require $file : null;
if (!is_array($cfg) || !is_string($cfg['key'] ?? null) || strlen($cfg['key']) < 32 || !is_array($cfg['models'] ?? null) || !$cfg['models']) $no(503, 'NOT_READY');
if (!in_array($_SERVER['REMOTE_ADDR'] ?? '', $cfg['ips'] ?? [], true)) $no(403, 'FORBIDDEN'); // 카페24 서버의 주소만
$auth = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
if ($auth === '' && function_exists('apache_request_headers')) foreach (apache_request_headers() as $k => $v) if (strtolower($k) === 'authorization') $auth = $v;
if (!hash_equals('Bearer ' . $cfg['key'], $auth)) $no(401, 'UNAUTHORIZED');
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') $no(405, 'METHOD_NOT_ALLOWED');
$raw = (string) file_get_contents('php://input', false, null, 0, 1_000_001);
$b = strlen($raw) > 1_000_000 ? null : json_decode($raw, true, 16);
if (!is_array($b) || !in_array($b['model'] ?? null, $cfg['models'], true) || !is_array($b['messages'] ?? null) || !array_is_list($b['messages']) || !$b['messages']) $no(422, 'INVALID_REQUEST');
$say = [];
foreach ($b['messages'] as $m) {
    if (!is_array($m) || !in_array($m['role'] ?? null, ['system', 'user', 'assistant'], true) || !is_string($m['content'] ?? null)) $no(422, 'INVALID_REQUEST');
    $say[] = ['role' => $m['role'], 'content' => $m['content']];
}
// 정해 둔 값만 넘긴다. 모델 받기·지우기 같은 다른 기능은 부를 수 없다
$go = ['model' => $b['model'], 'stream' => ($b['stream'] ?? false) === true, 'messages' => $say];
if (($b['format'] ?? '') === 'json') $go['format'] = 'json';
$opt = array_filter(array_intersect_key(is_array($b['options'] ?? null) ? $b['options'] : [], ['num_predict' => 1, 'num_ctx' => 1, 'temperature' => 1]), static fn ($v) => is_int($v) || is_float($v));
$opt['num_predict'] = max(1, min(4096, (int) ($opt['num_predict'] ?? 2048))); if (isset($opt['num_ctx'])) $opt['num_ctx'] = max(512, min(16384, (int) $opt['num_ctx']));
$go['options'] = $opt;
set_time_limit(330); ignore_user_abort(true); header('X-Accel-Buffering: no');
while (ob_get_level()) ob_end_clean();
$sent = false; $ch = curl_init('http://127.0.0.1:11434/api/chat');
curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROXY => '', CURLOPT_PROTOCOLS => CURLPROTO_HTTP, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 300,
    CURLOPT_HTTPHEADER => ['Content-Type: application/json'], CURLOPT_POSTFIELDS => json_encode($go, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
    CURLOPT_WRITEFUNCTION => static function ($ch, string $c) use (&$sent, $go): int {
        if ((int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE) !== 200) return 0;
        if (!$sent && $go['stream']) header('Content-Type: application/x-ndjson; charset=utf-8');
        $sent = true; echo $c; flush();
        return connection_aborted() ? 0 : strlen($c); // 받는 쪽이 끊으면 AI도 멈춘다
    }]);
curl_exec($ch); curl_close($ch);
if (!$sent) $no(503, 'AI_UNAVAILABLE');
