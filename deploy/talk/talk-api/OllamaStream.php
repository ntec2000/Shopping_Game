<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';

/** 우리 AI(이 컴퓨터의 Ollama나 사무실 ai-gate)가 쓰는 답을 조각마다 넘겨준다. 받는 쪽이 false를 돌려주면(회원이 멈춤) 바로 끊어 AI도 멈춘다 */
final class OllamaStream
{
    /** @param callable(string):bool $emit @return array{0:int,1:string,2:bool} 상태, 모은 글, 끝까지 왔는지 */
    public static function send(string $url, array $data, int $timeout, callable $emit, string $key = ''): array
    {
        $url = preg_replace('#^http://localhost(?=[:/])#', 'http://127.0.0.1', $url);
        $ch = curl_init($url);
        if ($ch === false) return [0, '', false];
        $buf = ''; $text = ''; $done = false; $size = 0;
        curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROXY => '', CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => $timeout,
            CURLOPT_PROTOCOLS => str_starts_with($url, 'https://') ? CURLPROTO_HTTPS : CURLPROTO_HTTP,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json', ...($key !== '' ? ['Authorization: Bearer ' . $key] : [])],
            CURLOPT_POSTFIELDS => json_encode($data, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
            CURLOPT_WRITEFUNCTION => static function ($ch, string $chunk) use (&$buf, &$text, &$done, &$size, $emit): int {
                if (($size += strlen($chunk)) > 4_000_000 || (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE) !== 200) return 0;
                $buf .= $chunk;
                while (($at = strpos($buf, "\n")) !== false) {
                    $j = json_decode(substr($buf, 0, $at), true, 16); $buf = substr($buf, $at + 1);
                    if (!is_array($j) || isset($j['error'])) return 0;
                    $d = $j['message']['content'] ?? '';
                    if (is_string($d) && $d !== '') { $text .= $d; if (!$emit($d)) return 0; }
                    if (($j['done'] ?? false) === true) $done = true;
                }
                return strlen($chunk);
            }]);
        try { curl_exec($ch); return [(int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE), $text, $done]; } finally { curl_close($ch); }
    }
}
