<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';
require_once __DIR__ . '/Handle.php';

/**
 * 아이디·비밀번호 로그인 대행 (서버 PC 전용).
 * 내가 정한 짧은 아이디를 원래 아이디로 바꾸는 일을 서버 안에서만 한다: 로그인 전에는 원래 아이디(카카오 번호 등)를 누구에게도 돌려주지 않는다.
 * 없는 아이디와 틀린 비밀번호는 같은 답과 비슷한 시간(없는 아이디도 톡 서버에 묻는다). 비밀번호와 토큰은 기록하지 않는다.
 * 톡 서버의 주소별 횟수 제한이 회원 주소로 걸리게 Apache가 본 주소(REMOTE_ADDR)만 X-Forwarded-For로 넘긴다(밖에서 온 같은 머리글은 쓰지 않는다).
 */
final class IdLogin
{
    /** @var callable(string $url, array $data, string $ip): array{0:int,1:?array} */
    private $http;
    /** 실패 답은 모두 이 시간(ms)에 맞춘다: 있는 아이디(비밀번호 비교)와 없는 아이디가 시간으로 갈리지 않게 */
    private const FLOOR_MS = 400;
    /** @var callable(int $us): void */
    private $sleep;

    /** @param array{synapse:string, serverName:string, origin:string, dir:string, rateDir:string} $cfg */
    public function __construct(private readonly array $cfg, ?callable $http = null, ?callable $sleep = null)
    {
        $this->http = $http ?? [self::class, 'post'];
        $this->sleep = $sleep ?? static fn (int $us) => usleep($us);
    }

    /** @return array{0:int,1:array} */
    public function handle(string $method, array $headers, string $body, string $ip, int $now): array
    {
        try {
            if ($method !== 'POST') return [405, self::err('METHOD_NOT_ALLOWED', '허용되지 않는 요청이에요')];
            if (($headers['origin'] ?? '') !== $this->cfg['origin'] || !in_array($headers['sec-fetch-site'] ?? 'same-origin', ['same-origin'], true)) return [403, self::err('FORBIDDEN_ORIGIN', '허용되지 않은 요청이에요')];
            if (!LocalHttp::localUrl($this->cfg['synapse'])) return [503, self::err('DISABLED', '업데이트 중이에요')];
            $q = strlen($body) <= 4096 ? json_decode($body, true) : null;
            $id = is_array($q) && is_string($q['id'] ?? null) ? strtolower(trim($q['id'])) : ''; $pw = is_array($q) && is_string($q['password'] ?? null) ? $q['password'] : '';
            if ($id === '' || strlen($id) > 255 || $pw === '' || strlen($pw) > 512) return self::no();
            // 아이디와 접속 주소를 함께 세어 1분 3번(남이 내 아이디로 틀려도 나는 막히지 않게), 아이디만은 넉넉히 1분 20번.
            // 있는 아이디와 없는 아이디가 429로 갈리지 않게 톡 서버보다 먼저 같은 규칙으로 건다
            if (!LocalHttp::perMinute($this->cfg['rateDir'], 'idl:' . $ip, 10, $now) || !LocalHttp::perMinute($this->cfg['rateDir'], 'idl:' . hash('sha256', $id . "\n" . $ip), 3, $now)
                || !LocalHttp::perMinute($this->cfg['rateDir'], 'idl:' . hash('sha256', $id), 20, $now)) return self::slow(60_000);
            $server = $this->cfg['serverName'];
            $local = preg_replace('/^@/', '', $id); $local = str_ends_with($local, ':' . $server) ? substr($local, 0, -strlen(':' . $server)) : $local;
            $user = Handle::valid($local) ? Handle::userOf($this->cfg['dir'], $local) : null;
            if ($user === null && preg_match('#^[a-z0-9._=/-]{1,64}$#', $local) === 1) $user = "@$local:$server";
            $user ??= '@x' . bin2hex(random_bytes(8)) . ":$server"; // 없는 아이디도 똑같이 톡 서버에 물어 시간을 맞춘다
            $data = ['type' => 'm.login.password', 'identifier' => ['type' => 'm.id.user', 'user' => $user], 'password' => $pw, 'initial_device_display_name' => '까까바톡 웹'];
            $dev = is_array($q['device'] ?? null) ? $q['device'] : [];
            if (($dev['user'] ?? null) === $user && is_string($dev['id'] ?? null) && preg_match('/^[A-Za-z0-9_-]{1,64}$/', $dev['id']) === 1) $data['device_id'] = $dev['id']; // 이 기기에서 쓰던 같은 계정이면 암호 열쇠를 이어 쓴다
            $t0 = hrtime(true);
            [$s, $r] = ($this->http)(rtrim($this->cfg['synapse'], '/') . '/_matrix/client/v3/login', $data, $ip);
            if ($s === 200 && is_string($r['user_id'] ?? null) && is_string($r['access_token'] ?? null)) return [200, array_intersect_key($r, ['user_id' => 1, 'access_token' => 1, 'device_id' => 1])];
            if ($s === 429) return self::slow(is_int($r['retry_after_ms'] ?? null) ? min(600_000, max(1000, $r['retry_after_ms'])) : 60_000);
            if ($s === 0 || $s >= 500) return [502, self::err('MATRIX_UNREACHABLE', '채팅 서버에 연결하지 못했어요')];
            try { LocalHttp::loginFails($this->cfg['rateDir'], $user, $now, true); } catch (\Throwable) { error_log('[talk-api] login-fails 저장 실패'); } // 세지 못해도 로그인 답은 그대로
            $left = self::FLOOR_MS * 1000 - intdiv(hrtime(true) - $t0, 1000); // 횟수 제한을 지난 요청만 여기까지 와서 기다린다
            if ($left > 0) ($this->sleep)($left);
            return self::no();
        } catch (\Throwable $t) {
            error_log('[talk-api] id-login 실패: ' . get_class($t)); // 비밀번호가 섞이지 않게 종류만
            return [500, self::err('SERVER_ERROR', '잠시 후 다시 시도하세요')];
        }
    }

    public static function post(string $url, array $data, string $ip): array
    {
        $ch = curl_init($url); if ($ch === false) return [0, null];
        $body = '';
        curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROXY => '', CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 10, CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'X-Forwarded-For: ' . (filter_var($ip, FILTER_VALIDATE_IP) ? $ip : '0.0.0.0'), 'X-Forwarded-Proto: https'],
            CURLOPT_POSTFIELDS => json_encode($data, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
            CURLOPT_WRITEFUNCTION => static function ($ch, string $chunk) use (&$body): int { if (strlen($body) + strlen($chunk) > 100_000) return 0; $body .= $chunk; return strlen($chunk); }]);
        try { $ok = curl_exec($ch); $s = $ok === false ? 0 : (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE); $j = json_decode($body, true); return [$s, is_array($j) ? $j : null]; }
        finally { curl_close($ch); }
    }

    private static function slow(int $ms): array { return [429, ['errcode' => 'M_LIMIT_EXCEEDED', 'error' => '잠시 후 다시 시도해 주세요. 로그인 시도가 많아 ' . (int) ceil($ms / 60_000) . '분쯤 기다려야 해요.', 'retry_after_ms' => $ms]]; }
    private static function no(): array { return [403, ['errcode' => 'M_FORBIDDEN', 'error' => '아이디나 비밀번호를 확인해 주세요.']]; }
    private static function err(string $code, string $msg): array { return ['code' => $code, 'message' => $msg]; }
}
