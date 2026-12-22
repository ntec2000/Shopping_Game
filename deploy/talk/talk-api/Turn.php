<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';

/**
 * 통화 중계(TURN) 열쇠 (서버 PC 전용). 로그인한 회원에게만 1시간짜리 열쇠를 받아 준다.
 * 중계 회사의 API 토큰은 웹 루트 밖 설정에만 두고 화면에는 보내지 않는다. 설정이 없으면 꺼져 있다.
 */
final class Turn
{
    private const API = 'https://rtc.live.cloudflare.com/v1/turn/keys/';
    /** @var callable(string $method, string $url, string $token, ?array $data): array{0:int,1:?array} */
    private $http;

    /** @param array{synapse:string, origin:string, rateDir:string, turnKeyId?:string, turnApiToken?:string} $cfg */
    public function __construct(private readonly array $cfg, ?callable $http = null)
    {
        $this->http = $http ?? [LocalHttp::class, 'request'];
    }

    /** @return array{0:int,1:array} */
    public function handle(string $method, array $headers, string $ip = ''): array
    {
        try {
            if ($method !== 'POST') return [405, self::err('METHOD_NOT_ALLOWED', '허용되지 않는 요청이에요')];
            if (($headers['origin'] ?? '') !== $this->cfg['origin']) return [403, self::err('FORBIDDEN_ORIGIN', '허용되지 않은 요청이에요')];
            if (preg_match('/^Bearer ([\x21-\x7e]{10,512})$/', $headers['authorization'] ?? '', $m) !== 1) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            $id = (string) ($this->cfg['turnKeyId'] ?? ''); $key = (string) ($this->cfg['turnApiToken'] ?? '');
            if (preg_match('/^[a-f0-9]{32}$/', $id) !== 1 || strlen($key) < 20 || !LocalHttp::localUrl($this->cfg['synapse'])) return [503, self::err('DISABLED', '업데이트 중이에요')];
            if (!LocalHttp::perMinute($this->cfg['rateDir'], 'turn:' . $ip, 30, time())) return [429, self::err('RATE_LIMITED', '잠시 후 다시 시도하세요')];
            [$s, $who] = ($this->http)('GET', rtrim($this->cfg['synapse'], '/') . '/_matrix/client/v3/account/whoami', $m[1], null);
            if ($s === 0 || $s >= 500) return [502, self::err('MATRIX_UNREACHABLE', '채팅 서버에 연결하지 못했어요')];
            $me = $who['user_id'] ?? null;
            if ($s !== 200 || !is_string($me)) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            if (!LocalHttp::perMinute($this->cfg['rateDir'], 'turn:' . $me, 10, time())) return [429, self::err('RATE_LIMITED', '잠시 후 다시 시도하세요')];
            [$s, $res] = ($this->http)('POST', self::API . $id . '/credentials/generate-ice-servers', $key, ['ttl' => 3600]);
            $out = [];
            foreach ((array) ($res['iceServers'] ?? []) as $sv) {
                if (!is_array($sv)) continue;
                // 53번 문은 브라우저가 막아 연결만 늦어진다
                $urls = array_values(array_filter((array) ($sv['urls'] ?? []), fn ($u) => is_string($u) && preg_match('#^(stun|turns?):[a-z0-9.-]+(:\d{2,5})?(\?transport=(udp|tcp))?$#', $u) === 1 && !preg_match('#:53(\?|$)#', $u)));
                if ($urls === []) continue;
                $one = ['urls' => $urls];
                if (is_string($sv['username'] ?? null) && is_string($sv['credential'] ?? null)) { $one['username'] = $sv['username']; $one['credential'] = $sv['credential']; }
                $out[] = $one;
            }
            return $s >= 200 && $s < 300 && $out !== [] ? [200, ['iceServers' => $out, 'ttl' => 3600]] : [502, self::err('TURN_ERROR', '통화 중계에 연결하지 못했어요')];
        } catch (\Throwable $t) {
            error_log('[talk-api] turn 실패: ' . get_class($t));
            return [500, self::err('SERVER_ERROR', '잠시 후 다시 시도하세요')];
        }
    }

    private static function err(string $code, string $msg): array { return ['code' => $code, 'message' => $msg]; }
}
