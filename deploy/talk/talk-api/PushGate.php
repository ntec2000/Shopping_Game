<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';

/**
 * 앱을 닫아도 오는 알림 (웹 푸시 통로, 톡 서버 PC 전용).
 * Synapse가 /_matrix/push/v1/notify로 "이 방에 새 글"만 알려 주면, 브라우저 회사의 알림 서버로 잠가서 넘긴다.
 * - 대화 내용과 보낸 사람은 받지도 보내지도 않는다(event_id_only). 방 번호는 그 브라우저만 열 수 있게 잠근다(RFC 8291).
 * - 로그인한 사람이 등록한 주소에만 보낸다(mac). 정해진 알림 서버가 아니면 연결하지 않는다(SSRF 방지).
 * - 열쇠(vapid.pem)는 push.dir에 처음 한 번 만든다. 지우면 모두 알림을 다시 켜야 한다.
 */
final class Push
{
    public const APP = 'com.kkakkabatalk.web';
    private const HOSTS = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com', '.notify.windows.com'];
    private const EC = ['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1', 'private_key_bits' => 2048];

    /** @var callable(string $method, string $url, string $token, ?array $data): array{0:int,1:?array} */
    private $matrix;
    /** @var callable(string $url, list<string> $headers, string $body): int */
    private $send;

    /** @param array{synapse:string, origin:string, rateDir:string, push:array{dir:string, url:string, hosts?:list<string>}} $cfg */
    public function __construct(private readonly array $cfg, ?callable $matrix = null, ?callable $send = null)
    {
        $this->matrix = $matrix ?? [LocalHttp::class, 'request'];
        $this->send = $send ?? [self::class, 'post'];
    }

    /** 화면이 부르는 곳. GET: 공개 열쇠, POST: 알림 주소 등록 @return array{0:int,1:array} */
    public function handle(string $method, array $headers, string $body, string $ip = ''): array
    {
        try {
            if ($method === 'GET') return [200, ['key' => self::b64($this->publicKey()), 'url' => $this->cfg['push']['url']]];
            if ($method !== 'POST') return [405, self::err('METHOD_NOT_ALLOWED', '허용되지 않는 요청이에요')];
            if (($headers['origin'] ?? '') !== $this->cfg['origin']) return [403, self::err('FORBIDDEN_ORIGIN', '허용되지 않은 요청이에요')];
            if (preg_match('/^Bearer ([\x21-\x7e]{10,512})$/', $headers['authorization'] ?? '', $m) !== 1) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            $b = json_decode($body, true);
            $to = is_array($b) ? ($b['endpoint'] ?? null) : null;
            $key = is_array($b) ? ($b['key'] ?? null) : null;
            if (!$this->allowed($to) || !is_string($key) || strlen(self::unb64($key)) !== 65) return [422, self::err('INVALID_REQUEST', '이 브라우저의 알림은 쓸 수 없어요')];
            if (!LocalHttp::localUrl($this->cfg['synapse'])) return [503, self::err('DISABLED', '아직 설정되지 않았어요')];
            if (!LocalHttp::perMinute($this->cfg['rateDir'], 'push:' . $ip, 30, time())) return [429, self::err('RATE_LIMITED', '잠시 후 다시 시도하세요')];
            [$s, $who] = ($this->matrix)('GET', rtrim($this->cfg['synapse'], '/') . '/_matrix/client/v3/account/whoami', $m[1], null);
            if ($s === 0 || $s >= 500) return [502, self::err('MATRIX_UNREACHABLE', '채팅 서버에 연결하지 못했어요')];
            if ($s !== 200 || !is_string($who['user_id'] ?? null)) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            return [200, ['mac' => $this->mac($to, $key)]];
        } catch (\Throwable $t) { return $this->failed($t); }
    }

    /** Synapse가 부르는 곳. rejected에 넣은 주소는 Synapse가 지운다 @return array{0:int,1:array} */
    public function notify(string $method, string $body): array
    {
        try {
            $n = $method === 'POST' ? (json_decode($body, true)['notification'] ?? null) : null;
            if (!is_array($n) || !is_array($n['devices'] ?? null)) return [400, self::err('INVALID_REQUEST', '요청 형식이 올바르지 않아요')];
            $room = $n['room_id'] ?? null;
            $fresh = is_string($n['event_id'] ?? null) && is_string($room) && strlen($room) <= 255; // 안 읽은 수만 바뀐 것은 알리지 않는다
            $rejected = []; $retry = false;
            foreach (array_slice($n['devices'], 0, 20) as $d) {
                $key = $d['pushkey'] ?? null; $data = $d['data'] ?? null;
                if (!is_string($key)) continue;
                $to = $data['endpoint'] ?? null; $auth = $data['auth'] ?? null; $mac = $data['mac'] ?? null; $text = $data['text'] ?? '';
                if (($d['app_id'] ?? '') !== self::APP || !$this->allowed($to) || !is_string($auth) || !is_string($mac) || !hash_equals($this->mac($to, $key), $mac)) { $rejected[] = $key; continue; }
                if (!$fresh) continue;
                $sealed = self::seal(json_encode(['r' => $room, 't' => LocalHttp::text($text, 100) ? $text : ''], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE), self::unb64($key), self::unb64($auth), $this->config());
                if ($sealed === null) { $rejected[] = $key; continue; }
                $s = ($this->send)($to, ['Content-Type: application/octet-stream', 'Content-Encoding: aes128gcm', 'TTL: 86400', 'Urgency: high',
                    'Topic: ' . substr(self::b64(hash('sha256', $room, true)), 0, 32), 'Authorization: ' . $this->vapid($to)], $sealed);
                if ($s === 404 || $s === 410) $rejected[] = $key; // 알림을 끄거나 앱을 지운 기기
                elseif ($s === 0 || $s === 429 || $s >= 500) $retry = true;
                elseif ($s >= 400) error_log("[talk-api] push 거절: $s");
            }
            return $retry ? [502, self::err('PUSH_UNREACHABLE', '잠시 후 다시 시도하세요')] : [200, ['rejected' => $rejected]];
        } catch (\Throwable $t) { return $this->failed($t); }
    }

    /** 브라우저만 열 수 있게 잠근다 (RFC 8291, aes128gcm). 열쇠 모양이 틀리면 null */
    public static function seal(string $plain, string $ua, string $auth, string $conf, ?\OpenSSLAsymmetricKey $mine = null, ?string $salt = null): ?string
    {
        if (strlen($ua) !== 65 || $ua[0] !== "\x04" || strlen($auth) !== 16) return null;
        $peer = @openssl_pkey_get_public("-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode(hex2bin('3059301306072a8648ce3d020106082a8648ce3d030107034200') . $ua), 64, "\n") . "-----END PUBLIC KEY-----\n");
        $mine ??= openssl_pkey_new(self::EC + ['config' => $conf]) ?: throw new \RuntimeException('EC');
        $shared = $peer ? openssl_pkey_derive($peer, $mine) : false;
        if ($shared === false) return null;
        $as = self::point($mine); $salt ??= random_bytes(16);
        $ikm = hash_hkdf('sha256', str_pad($shared, 32, "\0", STR_PAD_LEFT), 32, "WebPush: info\0" . $ua . $as, $auth);
        $cek = hash_hkdf('sha256', $ikm, 16, "Content-Encoding: aes128gcm\0", $salt);
        $nonce = hash_hkdf('sha256', $ikm, 12, "Content-Encoding: nonce\0", $salt);
        $ct = openssl_encrypt($plain . "\x02", 'aes-128-gcm', $cek, OPENSSL_RAW_DATA, $nonce, $tag);
        return $ct === false ? null : $salt . pack('N', 4096) . chr(65) . $as . $ct . $tag;
    }

    /** 보내는 쪽이 우리임을 밝히는 서명 (RFC 8292) */
    public function vapid(string $to): string
    {
        $u = parse_url($to);
        $aud = 'https://' . $u['host'] . (isset($u['port']) ? ':' . $u['port'] : '');
        $head = self::b64('{"typ":"JWT","alg":"ES256"}') . '.' . self::b64(json_encode(['aud' => $aud, 'exp' => time() + 43200, 'sub' => $this->cfg['origin']], JSON_UNESCAPED_SLASHES));
        if (!openssl_sign($head, $der, $this->key(), OPENSSL_ALGO_SHA256)) throw new \RuntimeException('SIGN');
        $r = substr($der, 4, ord($der[3])); $s = substr($der, 6 + strlen($r)); // DER을 64바이트 r|s로
        $fit = fn (string $x) => str_pad(ltrim($x, "\0"), 32, "\0", STR_PAD_LEFT);
        return 'vapid t=' . $head . '.' . self::b64($fit($r) . $fit($s)) . ', k=' . self::b64($this->publicKey());
    }

    public function publicKey(): string { return self::point($this->key()); }

    private function allowed(mixed $url): bool
    {
        if (!is_string($url) || strlen($url) > 1000 || preg_match('/^[\x21-\x7e]+$/', $url) !== 1) return false;
        $u = parse_url($url);
        if (!is_array($u) || ($u['scheme'] ?? '') !== 'https' || isset($u['user']) || isset($u['pass']) || !isset($u['host'])) return false;
        $host = strtolower($u['host']) . (isset($u['port']) ? ':' . $u['port'] : '');
        foreach ($this->cfg['push']['hosts'] ?? self::HOSTS as $h) if ($h[0] === '.' ? str_ends_with($host, $h) : $host === $h) return true;
        return false;
    }

    private function mac(string $to, string $key): string
    {
        openssl_pkey_export($this->key(), $pem, null, ['config' => $this->config()]);
        return self::b64(hash_hmac('sha256', $to . "\n" . $key, hash('sha256', 'push-mac' . $pem, true), true));
    }

    /** 윈도 XAMPP는 openssl 설정 파일을 못 찾을 때가 있어 빈 설정을 함께 둔다 */
    private function config(): string
    {
        $f = $this->cfg['push']['dir'] . '/openssl.cnf';
        if (!is_file($f)) { LocalHttp::directory($this->cfg['push']['dir']); file_put_contents($f, "[req]\ndistinguished_name=dn\n[dn]\n", LOCK_EX); }
        return $f;
    }

    private ?\OpenSSLAsymmetricKey $vapidKey = null;
    private function key(): \OpenSSLAsymmetricKey
    {
        if ($this->vapidKey) return $this->vapidKey;
        $conf = $this->config(); $f = $this->cfg['push']['dir'] . '/vapid.pem';
        $h = fopen($f, 'c+');
        if ($h === false || !flock($h, LOCK_EX)) throw new \RuntimeException('STORAGE');
        try {
            $pem = (string) stream_get_contents($h);
            if ($pem === '') {
                $k = openssl_pkey_new(self::EC + ['config' => $conf]);
                if (!$k || !openssl_pkey_export($k, $pem, null, ['config' => $conf]) || fwrite($h, $pem) !== strlen($pem) || !fflush($h)) throw new \RuntimeException('STORAGE');
            }
        } finally { flock($h, LOCK_UN); fclose($h); }
        return $this->vapidKey = openssl_pkey_get_private($pem) ?: throw new \RuntimeException('KEY');
    }

    private static function point(\OpenSSLAsymmetricKey $k): string
    {
        $ec = openssl_pkey_get_details($k)['ec'];
        return "\x04" . str_pad($ec['x'], 32, "\0", STR_PAD_LEFT) . str_pad($ec['y'], 32, "\0", STR_PAD_LEFT);
    }

    /** @param list<string> $headers */
    private static function post(string $url, array $headers, string $body): int
    {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_HTTPHEADER => $headers, CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
            CURLOPT_SSL_OPTIONS => CURLSSLOPT_NATIVE_CA, // php.ini의 인증서 목록 파일이 없거나 깨져도 윈도의 목록으로 확인한다
            CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_TIMEOUT => 10, CURLOPT_WRITEFUNCTION => static fn ($ch, string $x): int => strlen($x)]);
        return curl_exec($ch) === false ? 0 : (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    }

    public static function b64(string $s): string { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }
    public static function unb64(string $s): string { return (string) base64_decode(strtr($s, '-_', '+/'), true); }
    private function failed(\Throwable $t): array { error_log('[talk-api] push 실패: ' . get_class($t) . ' ' . $t->getLine()); return [500, self::err('SERVER_ERROR', '잠시 후 다시 시도하세요')]; }
    private static function err(string $code, string $msg): array { return ['code' => $code, 'message' => $msg]; }
}
