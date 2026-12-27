<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';
require_once __DIR__ . '/PushGate.php';

/**
 * 한 계정은 기기 하나에서만 (서버 PC 전용).
 * 간편 로그인과 QR 로그인은 비밀번호가 없어 화면이 다른 기기를 지울 수 없다. 방금 로그인한 기기만 남기고 관리자 API로 지운다.
 * 로그아웃된 기기에는 앱을 닫아 두었어도 알림을 보낸다(알림을 켠 기기만). GET(또는 예전 앱의 X-Look: 1)이면 아무것도 지우지 않고 비밀번호가 틀린 횟수만 알려 준다.
 * 누구의 기기를 지울지는 화면이 보낸 값이 아니라 로그인 토큰으로만 정한다. 토큰은 기록하지 않는다.
 */
final class OneDevice
{
    /** @var callable(string $method, string $url, string $token, ?array $data): array{0:int,1:?array} */
    private $http;
    /** @var callable(list<array> $devices): void */
    private $push;

    /** @param array{synapse:string, adminToken:string, origin:string, rateDir:string} $cfg */
    public function __construct(private readonly array $cfg, ?callable $http = null, ?callable $push = null)
    {
        $this->http = $http ?? [LocalHttp::class, 'request'];
        $this->push = $push ?? function (array $devices): void { (new Push($this->cfg))->notify('POST', json_encode(['notification' => ['event_id' => 'login', 'room_id' => 'login', 'devices' => $devices]], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE)); };
    }

    /** @return array{0:int,1:array} [HTTP 상태, 응답] */
    public function handle(string $method, array $headers, string $ip = ''): array
    {
        try {
            if ($method !== 'POST' && $method !== 'GET') return [405, self::err('METHOD_NOT_ALLOWED', '허용되지 않는 요청이에요')];
            if (($headers['origin'] ?? ($method === 'GET' ? $this->cfg['origin'] : '')) !== $this->cfg['origin']) return [403, self::err('FORBIDDEN_ORIGIN', '허용되지 않은 요청이에요')];
            if (preg_match('/^Bearer ([\x21-\x7e]{10,512})$/', $headers['authorization'] ?? '', $m) !== 1) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            if (!LocalHttp::localUrl($this->cfg['synapse'])) return [503, self::err('DISABLED', '아직 설정되지 않았어요')];
            if (!LocalHttp::perMinute($this->cfg['rateDir'], 'one:' . $ip, 30, time())) return [429, self::err('RATE_LIMITED', '잠시 후 다시 시도하세요')];
            $base = rtrim($this->cfg['synapse'], '/');
            [$s, $who] = ($this->http)('GET', "$base/_matrix/client/v3/account/whoami", $m[1], null);
            if ($s === 0 || $s >= 500) return [502, self::err('MATRIX_UNREACHABLE', '채팅 서버에 연결하지 못했어요')];
            $me = $who['user_id'] ?? null;
            $mine = $who['device_id'] ?? null;
            if ($s !== 200 || !is_string($me) || !is_string($mine) || $mine === '') return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            $look = $method === 'GET' || ($headers['x-look'] ?? '') === '1';
            if (!LocalHttp::perMinute($this->cfg['rateDir'], ($look ? 'look:' : 'one:') . $me, 5, time())) return [429, self::err('RATE_LIMITED', '잠시 후 다시 시도하세요')];

            if ($look) { [$n, $at] = LocalHttp::loginFails($this->cfg['rateDir'], $me, time()); return [200, ['fails' => $n, 'failAt' => $at * 1000]]; }

            $user = "$base/_synapse/admin/v2/users/" . rawurlencode($me);
            [$s, $list] = ($this->http)('GET', "$user/devices", $this->cfg['adminToken'], null);
            if ($s !== 200 || !is_array($list['devices'] ?? null)) return [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')];
            $ids = array_values(array_filter(array_column($list['devices'], 'device_id'), fn ($d) => is_string($d) && $d !== $mine));
            if ($ids === []) return [200, ['dropped' => 0]];
            $tell = $this->pushers($base, $me, $mine); // 기기를 지우면 알림 주소도 사라져 먼저 읽는다
            [$s] = ($this->http)('POST', "$user/delete_devices", $this->cfg['adminToken'], ['devices' => $ids]);
            if ($s !== 200) return [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')];
            if ($tell !== []) try { ($this->push)($tell); } catch (\Throwable $t) { error_log('[talk-api] one-device 알림 실패: ' . get_class($t)); }
            return [200, ['dropped' => count($ids)]];
        } catch (\Throwable $t) {
            error_log('[talk-api] one-device 실패: ' . get_class($t)); // 메시지에 토큰이 섞일 수 있어 종류만 남김
            return [500, self::err('SERVER_ERROR', '잠시 후 다시 시도하세요')];
        }
    }

    /** 로그아웃될 기기의 알림 주소. 못 읽어도 로그아웃은 한다 @return list<array> */
    private function pushers(string $base, string $me, string $mine): array
    {
        if (empty($this->cfg['push']['dir'])) return [];
        [$s, $r] = ($this->http)('GET', "$base/_synapse/admin/v1/users/" . rawurlencode($me) . '/pushers', $this->cfg['adminToken'], null);
        $out = [];
        foreach ($s === 200 && is_array($r['pushers'] ?? null) ? $r['pushers'] : [] as $p) {
            if (($p['app_id'] ?? '') !== Push::APP || !is_array($p['data'] ?? null) || ($p['device_id'] ?? '') === $mine) continue;
            $say = $p['data']['login'] ?? null;
            $out[] = ['app_id' => Push::APP, 'pushkey' => $p['pushkey'] ?? null, 'data' => ['text' => LocalHttp::text($say, 100) ? $say : '다른 기기에서 로그인했어요. 내가 아니면 비밀번호를 바꿔 주세요.'] + $p['data']];
        }
        return array_slice($out, 0, 3); // 로그인 답이 늦어지지 않게
    }

    private static function err(string $code, string $msg): array { return ['code' => $code, 'message' => $msg]; }
}
