<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';

/**
 * 모임 찾기에 나온 모임 신고 (서버 PC 전용). 들어가지 않은 사람은 톡 서버의 메시지 신고를 쓸 수 없어 따로 받는다.
 * 서로 다른 3명이 신고하면 목록에서 먼저 내리고, 관리자 화면의 "톡에서 들어온 신고"에 보인다. 모임 자체는 막지 않는다.
 * 신고는 90일, 500개까지만 둔다.
 */
final class RoomReport
{
    public const REASONS = ['spam', 'abuse', 'sexual', 'scam', 'illegal', 'minor', 'privacy', 'other'];
    /** @var callable(string $method, string $url, string $token, ?array $data): array{0:int,1:?array} */
    private $http;

    /** @param array{synapse:string, adminToken:string, origin:string, rateDir:string, talkAdmin:array{dir:string}} $cfg */
    public function __construct(private readonly array $cfg, ?callable $http = null) { $this->http = $http ?? [LocalHttp::class, 'request']; }

    /** @return array{0:int,1:array} */
    public function handle(string $method, array $headers, string $body, string $ip = ''): array
    {
        try {
            if ($method !== 'POST') return [405, self::err('METHOD_NOT_ALLOWED', '허용되지 않는 요청이에요')];
            if (($headers['origin'] ?? '') !== $this->cfg['origin']) return [403, self::err('FORBIDDEN_ORIGIN', '허용되지 않은 요청이에요')];
            if (preg_match('/^Bearer ([\x21-\x7e]{10,512})$/D', $headers['authorization'] ?? '', $m) !== 1) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            $b = json_decode($body, true);
            $room = is_array($b) ? ($b['roomId'] ?? null) : null;
            if (!is_string($room) || strlen($room) > 255 || preg_match('/^![A-Za-z0-9._~-]+(:[A-Za-z0-9.-]+(:\d{1,5})?)?$/D', $room) !== 1 || !in_array($b['reason'] ?? null, self::REASONS, true)) return [422, self::err('INVALID_REQUEST', '신고 내용을 다시 확인해 주세요')];
            if (!LocalHttp::localUrl($this->cfg['synapse'])) return [503, self::err('DISABLED', '아직 설정되지 않았어요')];
            if (!LocalHttp::perMinute($this->cfg['rateDir'], 'report:' . $ip, 30, time())) return [429, self::err('RATE_LIMITED', '잠시 후 다시 시도하세요')];
            $api = rtrim($this->cfg['synapse'], '/');
            [$s, $who] = ($this->http)('GET', "$api/_matrix/client/v3/account/whoami", $m[1], null);
            if ($s === 0 || $s >= 500) return [502, self::err('MATRIX_UNREACHABLE', '채팅 서버에 연결하지 못했어요')];
            $me = $who['user_id'] ?? null;
            if ($s !== 200 || !is_string($me)) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            if (!LocalHttp::perMinute($this->cfg['rateDir'], 'report:' . $me, 5, time())) return [429, self::err('RATE_LIMITED', '잠시 후 다시 시도하세요')];

            $list = "$api/_matrix/client/v3/directory/list/room/" . rawurlencode($room);
            [$s, $seen] = ($this->http)('GET', $list, '', null);
            if ($s !== 200 || ($seen['visibility'] ?? null) !== 'public') return [404, self::err('NOT_LISTED', '이제 모임 찾기에 없는 모임이에요')];
            [, $info] = ($this->http)('GET', "$api/_synapse/admin/v1/rooms/" . rawurlencode($room), $this->cfg['adminToken'], null);
            $name = is_string($info['name'] ?? null) ? LocalHttp::clean($info['name'], 50) : '';
            if ($this->add(['at' => time(), 'room' => $room, 'name' => $name, 'user' => $me, 'reason' => $b['reason'], 'open' => true]) < 3) return [200, ['hidden' => false]];
            [$s] = ($this->http)('PUT', $list, $this->cfg['adminToken'], ['visibility' => 'private']);
            if ($s !== 200) { error_log('[talk-api] room-report: 목록에서 내리지 못함 ' . $s); return [200, ['hidden' => false]]; } // 신고는 남았다. 다음 신고 때 다시 해 본다
            $this->close($room);
            return [200, ['hidden' => true]];
        } catch (\Throwable $t) {
            error_log('[talk-api] room-report 실패: ' . get_class($t));
            return [500, self::err('SERVER_ERROR', '잠시 후 다시 시도하세요')];
        }
    }

    /** 관리자 화면에 보낼 목록 (새것 먼저) @return list<array> */
    public static function rows(string $dir): array
    {
        return array_map(fn ($r) => ['at' => gmdate('Y-m-d\TH:i:s\Z', $r['at']), 'roomId' => $r['room'], 'eventId' => '모임 신고', 'reporter' => $r['user'], 'reason' => "[{$r['reason']}] {$r['name']}" . ($r['open'] ? '' : ' (목록에서 내림)')],
            array_reverse(self::edit($dir, fn (array $all) => $all)));
    }

    /** 같은 사람의 같은 모임 신고는 한 번만 센다 @return int 이 모임을 신고한 사람 수 */
    private function add(array $row): int
    {
        $same = fn (array $r) => $r['open'] && $r['room'] === $row['room'];
        return count(array_filter(self::edit($this->cfg['talkAdmin']['dir'], function (array $all) use ($row, $same) {
            foreach ($all as $r) if ($same($r) && $r['user'] === $row['user']) return $all;
            $all[] = $row; return $all;
        }), $same));
    }
    private function close(string $room): void
    {
        self::edit($this->cfg['talkAdmin']['dir'], fn (array $all) => array_map(fn ($r) => $r['room'] === $room ? ['open' => false] + $r : $r, $all));
    }

    private static function edit(string $dir, callable $fn): array
    {
        LocalHttp::directory($dir);
        $h = @fopen($dir . '/room-reports.json', 'c+');
        if ($h === false) throw new \RuntimeException('STORAGE');
        try {
            if (!flock($h, LOCK_EX)) throw new \RuntimeException('STORAGE');
            $raw = (string) stream_get_contents($h);
            $all = $raw === '' ? [] : json_decode($raw, true, 8, JSON_THROW_ON_ERROR);
            $next = array_slice($fn(array_values(array_filter($all, fn ($r) => $r['at'] > time() - 90 * 86400))), -500);
            if ($next !== $all) LocalHttp::write($h, $next);
            return $next;
        } finally { flock($h, LOCK_UN); fclose($h); }
    }
    private static function err(string $code, string $msg): array { return ['code' => $code, 'message' => $msg]; }
}
