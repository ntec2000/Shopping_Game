<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';

/**
 * 바깥 AI 회사의 API. OpenAI와 같은 모양(OpenAI, 카페24 LLM Router 등)과 클로드(주소가 /v1/messages로 끝남)를 받는다.
 * 설정에 열쇠가 있고, 회원이 동의한 부탁(out: true)일 때만 부른다.
 * 주소는 설정에서만 정한다. https만 쓰고 다른 주소로 넘어가지 않는다.
 */
final class CloudAi
{
    /** 설정이 온전하면 돌려주고 아니면 null. $what: chat(글) 또는 stt(녹음) */
    public static function ready(mixed $c, string $what): ?array
    {
        if (!is_array($c) || !LocalHttp::text($c['name'] ?? null, 40) || !is_string($c['key'] ?? null) || !preg_match('/^[\x21-\x7e]{10,512}$/D', $c['key'])) return null;
        $url = $c[$what . 'Url'] ?? null; $p = is_string($url) ? parse_url($url) : null;
        if (!is_array($p) || ($p['scheme'] ?? '') !== 'https' || ($p['host'] ?? '') === '' || isset($p['user']) || isset($p['pass']) || isset($p['query']) || isset($p['fragment'])) return null;
        return LocalHttp::text($c[$what . 'Model'] ?? null, 120) ? ['name' => $c['name'], 'key' => $c['key'], 'url' => $url, 'model' => $c[$what . 'Model']] : null;
    }

    /** 회원 모두를 합친 하루 횟수. 요금이 끝없이 늘지 않게 한다 */
    public static function spend(string $dir, int $max, int $now): bool
    {
        $day = gmdate('Ymd', $now); $ok = false;
        LocalHttp::store($dir, 'cloud', ['day' => $day, 'n' => 0], static function (array $s) use ($day, $max, &$ok): array {
            if (($s['day'] ?? '') !== $day) $s = ['day' => $day, 'n' => 0];
            if ($ok = $s['n'] < $max) $s['n']++;
            return $s;
        });
        return $ok;
    }

    /** @param array|string $body 배열이면 JSON, 글이면 보낼 녹음 파일의 자리 @return array{0:int,1:?array} */
    public static function send(array $c, array|string $body, string $name = '', string $mime = '', int $timeout = 60): array
    {
        $ch = curl_init($c['url']);
        if ($ch === false) return [0, null];
        $out = ''; $json = is_array($body); $claude = $json && str_ends_with($c['url'], '/v1/messages');
        if ($claude) $body = self::claude($body);
        curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => $timeout,
            CURLOPT_SSL_OPTIONS => CURLSSLOPT_NATIVE_CA, // XAMPP에 인증서 목록이 없어도 윈도우의 목록으로 확인한다
            CURLOPT_HTTPHEADER => [...($claude ? ['x-api-key: ' . $c['key'], 'anthropic-version: 2026-10-21'] : ['Authorization: Bearer ' . $c['key']]), ...($json ? ['Content-Type: application/json'] : [])],
            CURLOPT_POSTFIELDS => $json ? json_encode($body, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE) : ['model' => $c['model'], 'response_format' => 'json', 'file' => new CURLFile($body, $mime, $name)],
            CURLOPT_WRITEFUNCTION => static function ($ch, string $chunk) use (&$out): int {
                if (strlen($out) + strlen($chunk) > 2_000_000) return 0;
                $out .= $chunk;
                return strlen($chunk);
            }]);
        $ok = curl_exec($ch); $status = $ok === false ? 0 : (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE); curl_close($ch);
        $j = json_decode($out, true, 32);
        return [$status, is_array($j) ? ($claude ? self::fromClaude($j) : $j) : null];
    }

    /** 클로드는 지시(system)를 따로 받는다. 짧은 답이라 생각은 적게(low) */
    public static function claude(array $b): array
    {
        $sys = []; $talk = [];
        foreach ($b['messages'] as $m) if ($m['role'] === 'system') $sys[] = $m['content']; else $talk[] = $m;
        return ['model' => $b['model'], 'max_tokens' => 8000, 'system' => implode("\n", $sys), 'messages' => $talk, 'output_config' => ['effort' => 'low']];
    }

    /** 클로드의 답을 다른 회사와 같은 모양으로. 답하지 않기로 했거나 도중에 잘린 답은 쓰지 않는다 */
    public static function fromClaude(array $j): array
    {
        $t = ($j['stop_reason'] ?? '') !== 'end_turn' ? null : implode('', array_map(static fn ($x) => ($x['type'] ?? '') === 'text' ? (string) ($x['text'] ?? '') : '', $j['content'] ?? []));
        return ['choices' => [['message' => ['content' => $t]]]];
    }
}
