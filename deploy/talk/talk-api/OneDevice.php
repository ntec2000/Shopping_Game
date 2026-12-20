<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';

/**
 * 한 계정은 기기 하나에서만 (서버 PC 전용).
 * 간편 로그인과 QR 로그인은 비밀번호가 없어 화면이 다른 기기를 지울 수 없다. 방금 로그인한 기기만 남기고 관리자 API로 지운다.
 * 누구의 기기를 지울지는 화면이 보낸 값이 아니라 로그인 토큰으로만 정한다. 토큰은 기록하지 않는다.
 */
final class OneDevice
{
    /** @var callable(string $method, string $url, string $token, ?array $data): array{0:int,1:?array} */
    private $http;

    /** @param array{synapse:string, adminToken:string, origin:string, rateDir:string} $cfg */
    public function __construct(private readonly array $cfg, ?callable $http = null)
    {
        $this->http = $http ?? [LocalHttp::class, 'request'];
    }

    /** @return array{0:int,1:array} [HTTP 상태, 응답] */
    public function handle(string $method, array $headers, string $ip = ''): array
    {
        try {
            if ($method !== 'POST') return [405, self::err('METHOD_NOT_ALLOWED', '허용되지 않는 요청이에요')];
            if (($headers['origin'] ?? '') !== $this->cfg['origin']) return [403, self::err('FORBIDDEN_ORIGIN', '허용되지 않은 요청이에요')];
            if (preg_match('/^Bearer ([\x21-\x7e]{10,512})$/', $headers['authorization'] ?? '', $m) !== 1) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            if (!LocalHttp::localUrl($this->cfg['synapse'])) return [503, self::err('DISABLED', '아직 설정되지 않았어요')];
            if (!LocalHttp::perMinute($this->cfg['rateDir'], 'one:' . $ip, 30, time())) return [429, self::err('RATE_LIMITED', '잠시 후 다시 시도하세요')];
            $base = rtrim($this->cfg['synapse'], '/');
            [$s, $who] = ($this->http)('GET', "$base/_matrix/client/v3/account/whoami", $m[1], null);
            if ($s === 0 || $s >= 500) return [502, self::err('MATRIX_UNREACHABLE', '채팅 서버에 연결하지 못했어요')];
            $me = $who['user_id'] ?? null;
            $mine = $who['device_id'] ?? null;
            if ($s !== 200 || !is_string($me) || !is_string($mine) || $mine === '') return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            if (!LocalHttp::perMinute($this->cfg['rateDir'], 'one:' . $me, 5, time())) return [429, self::err('RATE_LIMITED', '잠시 후 다시 시도하세요')];

            $user = "$base/_synapse/admin/v2/users/" . rawurlencode($me);
            [$s, $list] = ($this->http)('GET', "$user/devices", $this->cfg['adminToken'], null);
            if ($s !== 200 || !is_array($list['devices'] ?? null)) return [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')];
            $ids = array_values(array_filter(array_column($list['devices'], 'device_id'), fn ($d) => is_string($d) && $d !== $mine));
            if ($ids === []) return [200, ['dropped' => 0]];
            [$s] = ($this->http)('POST', "$user/delete_devices", $this->cfg['adminToken'], ['devices' => $ids]);
            return $s === 200 ? [200, ['dropped' => count($ids)]] : [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')];
        } catch (\Throwable $t) {
            error_log('[talk-api] one-device 실패: ' . get_class($t)); // 메시지에 토큰이 섞일 수 있어 종류만 남김
            return [500, self::err('SERVER_ERROR', '잠시 후 다시 시도하세요')];
        }
    }

    private static function err(string $code, string $msg): array { return ['code' => $code, 'message' => $msg]; }
}
