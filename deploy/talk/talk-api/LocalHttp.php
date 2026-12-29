<?php
declare(strict_types=1);

/** 두 통로의 로컬 HTTP 전송. 리다이렉트·프록시를 사용하지 않는다. */
final class LocalHttp
{
    public static function localUrl(mixed $url, bool $ollama = false): bool
    {
        if (!is_string($url)) return false;
        $p = parse_url($url);
        return is_array($p) && ($p['scheme'] ?? '') === 'http'
            && in_array($p['host'] ?? '', $ollama ? ['127.0.0.1', 'localhost'] : ['127.0.0.1'], true)
            && !isset($p['user']) && !isset($p['pass'])
            && !isset($p['query']) && !isset($p['fragment'])
            && in_array($p['path'] ?? '', $ollama ? ['/api/chat'] : ['', '/'], true);
    }

    /** AI 서버 주소. 이 PC의 Ollama, 또는 다른 서버로 옮겼을 때 열쇠(32자 이상)를 붙인 https 주소만 */
    public static function aiUrl(mixed $url, string $key): bool
    {
        if (self::localUrl($url, true)) return true;
        $p = is_string($url) ? parse_url($url) : false;
        return strlen($key) >= 32 && is_array($p) && ($p['scheme'] ?? '') === 'https' && ($p['host'] ?? '') !== ''
            && !isset($p['user']) && !isset($p['pass']) && !isset($p['query']) && !isset($p['fragment']) && ($p['path'] ?? '') === '/api/chat';
    }

    /** @return array{0:int,1:?array} */
    public static function request(string $method, string $url, string $token, ?array $data = null, int $timeout = 10): array
    {
        // localhost도 DNS를 거치지 않고 IPv4 루프백으로 고정한다.
        $url = preg_replace('#^http://localhost(?=[:/])#', 'http://127.0.0.1', $url);
        $ch = curl_init($url);
        if ($ch === false) return [0, null];
        $body = '';
        $headers = ['Content-Type: application/json'];
        if ($token !== '') $headers[] = 'Authorization: Bearer ' . $token;
        curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_SSL_OPTIONS => CURLSSLOPT_NATIVE_CA, // php.ini에 인증서 목록이 없어도 윈도의 목록으로 확인한다
            CURLOPT_PROXY => '', CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => $timeout,
            CURLOPT_PROTOCOLS => str_starts_with($url, 'https://') ? CURLPROTO_HTTPS : CURLPROTO_HTTP, CURLOPT_HTTPHEADER => $headers,
            CURLOPT_WRITEFUNCTION => static function ($ch, string $chunk) use (&$body): int {
                if (strlen($body) + strlen($chunk) > 1_000_000) return 0;
                $body .= $chunk;
                return strlen($chunk);
            }]);
        if ($data !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($data, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE));
        try {
            $ok = curl_exec($ch);
            $status = $ok === false ? 0 : (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
            $json = json_decode($body, true);
            return [$status, is_array($json) ? $json : null];
        } finally { curl_close($ch); }
    }

    public static function text(mixed $s, int $max, int $min = 1): bool
    {
        return is_string($s) && preg_match('//u', $s) === 1
            && ($n = preg_match_all('/./us', $s)) >= $min && $n <= $max;
    }

    public static function clean(string $s, int $max): string
    {
        $s = preg_replace('/[\p{Cc}\p{Cf}]/u', '', str_replace(["\r\n", "\r"], "\n", $s));
        return implode('', array_slice(preg_split('//u', $s ?? '', -1, PREG_SPLIT_NO_EMPTY) ?: [], 0, $max));
    }

    /** 파일이 손상되거나 저장할 수 없으면 통과시키지 않는다. */
    public static function write($h, array $data): void
    {
        $s = json_encode($data, JSON_THROW_ON_ERROR);
        if (!rewind($h) || !ftruncate($h, 0) || fwrite($h, $s) !== strlen($s) || !fflush($h)) throw new RuntimeException('STORAGE');
    }

    /** 1분에 max번까지. 읽고 더하고 쓰는 동안 잠그며, 기록할 수 없으면 막는다 */
    public static function perMinute(string $dir, string $who, int $max, int $now): bool
    {
        if ($dir === '' || (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir))) return false;
        if (random_int(1, 50) === 1) foreach (glob($dir . '/*.rate') ?: [] as $old) if ((int) @filemtime($old) < time() - 300) @unlink($old);
        $h = @fopen($dir . '/' . hash('sha256', $who) . '-' . intdiv($now, 60) . '.rate', 'c+');
        if ($h === false) return false;
        try {
            if (!flock($h, LOCK_EX)) return false;
            $n = (int) stream_get_contents($h) + 1;
            return $n <= $max && rewind($h) && fwrite($h, (string) $n) !== false && fflush($h);
        } finally { flock($h, LOCK_UN); fclose($h); }
    }

    /** $dir/$name.json을 잠그고 고친다. 파일이 손상됐으면 빈 값으로 보지 않고 멈춘다 */
    public static function store(string $dir, string $name, array $empty, callable $f): array
    {
        self::directory($dir);
        $l = fopen("$dir/$name.lock", 'c');
        if ($l === false || !flock($l, LOCK_EX)) throw new RuntimeException('STORAGE');
        try {
            $was = is_file("$dir/$name.json") ? json_decode((string) file_get_contents("$dir/$name.json"), true, 8, JSON_THROW_ON_ERROR) : $empty;
            $new = $f($was);
            if ($new === $was) return $new;
            $s = json_encode($new, JSON_THROW_ON_ERROR);
            if (file_put_contents("$dir/$name.new", $s) !== strlen($s) || !rename("$dir/$name.new", "$dir/$name.json")) throw new RuntimeException('STORAGE');
            return $new;
        } finally { flock($l, LOCK_UN); fclose($l); }
    }

    /** 아이디별로 틀린 비밀번호 수와 마지막 시각. 아이디는 알아볼 수 없게 바꿔 두고, 7일이 지나면 지운다. $add면 하나 더한다 @return array{0:int,1:int} */
    public static function loginFails(string $dir, string $user, int $now, bool $add = false): array
    {
        $k = hash('sha256', 'fail:' . $user);
        $all = self::store($dir, 'login-fails', [], static function (array $was) use ($k, $now, $add): array {
            $was = array_filter($was, static fn ($x) => is_array($x) && ($x[1] ?? 0) > $now - 7 * 86400);
            if (!$add) return $was;
            $n = ($was[$k][1] ?? 0) > $now - 86400 ? (int) $was[$k][0] : 0; // 하루 동안 조용했으면 새로 센다
            unset($was[$k]); $was[$k] = [$n + 1, $now];
            return array_slice($was, -5000, null, true); // shortcut: 5,000명까지 기억한다. 넘치면 오래된 것부터 잊는다
        });
        return $all[$k] ?? [0, 0];
    }

    public static function directory(string $dir): void
    {
        if ($dir === '' || (!is_dir($dir) && !@mkdir($dir, 0700, true) && !is_dir($dir))) throw new RuntimeException('STORAGE');
    }
}
