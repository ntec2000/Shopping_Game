<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';
require_once __DIR__ . '/RoomReport.php';

final class TalkAdmin
{
    private const KIND = 'com.kkakkabatalk.kind';
    private $http;
    public function __construct(private readonly array $cfg, ?callable $http = null, private readonly ?Closure $now = null, private readonly ?Closure $send = null)
    {
        $this->http = $http ?? [LocalHttp::class, 'request'];
    }

    public function handle(string $method, array $headers, string $body): array
    {
        try {
            $a = $this->cfg['talkAdmin'] ?? [];
            if (!is_array($a) || !is_string($a['secret'] ?? null) || strlen($a['secret']) < 32
                || !is_string($a['dir'] ?? null) || $a['dir'] === '' || !$this->ready()) return [503, ['code' => 'DISABLED']];
            if ($method !== 'POST') return [405, ['code' => 'METHOD_NOT_ALLOWED']];
            if (isset($headers['origin'])) return [403, ['code' => 'FORBIDDEN_ORIGIN']];
            if (strlen($body) > 16384) return [422, ['code' => 'INVALID_REQUEST']];
            $time = $headers['x-kkb-time'] ?? ''; $nonce = $headers['x-kkb-nonce'] ?? ''; $sign = $headers['x-kkb-sign'] ?? '';
            $now = $this->now ? ($this->now)() : time();
            if (!preg_match('/^[0-9]{1,12}$/D', $time) || abs($now - (int) $time) > 60
                || !preg_match('/^[A-Za-z0-9_-]{16,64}$/D', $nonce) || !preg_match('/^[a-fA-F0-9]{64}$/D', $sign)
                || !hash_equals(hash_hmac('sha256', $time . "\n" . $nonce . "\n" . $body, $a['secret']), strtolower($sign))) return [401, ['code' => 'UNAUTHORIZED']];
            if (!$this->nonce($nonce, (int) $time, $now, $a['dir'])) return [409, ['code' => 'NONCE_REUSED']];
            $b = json_decode($body, true, 8);
            return $this->act(is_array($b) ? $b : [], $nonce);
        } catch (Throwable $e) {
            error_log('[talk-api] talk-admin: ' . get_class($e));
            return [503, ['code' => 'ADMIN_UNAVAILABLE']];
        }
    }

    private function ready(): bool
    {
        return LocalHttp::localUrl($this->cfg['synapse'] ?? null)
            && is_string($this->cfg['adminToken'] ?? null) && preg_match('/^[\x21-\x7e]{10,512}$/D', $this->cfg['adminToken'])
            && is_string($this->cfg['serverName'] ?? null) && preg_match('/^[A-Za-z0-9.-]+(?::[0-9]{1,5})?$/D', $this->cfg['serverName']);
    }

    /** 누가 요청했는지 확인한 뒤에만 부른다: 쇼핑 서버의 서명(handle) 또는 앱 안의 관리자(Admins) */
    public function act(array $b, string $nonce = ''): array
    {
        if (!$this->ready()) return [503, ['code' => 'DISABLED']];
        if (!is_string($b['action'] ?? null)) return [422, ['code' => 'INVALID_REQUEST']];
        if ($b['action'] === 'status') return [200, $this->status()];
        if ($b['action'] === 'sanction') return $this->sanction($b);
        if ($b['action'] === 'order-alert') return $this->orderAlert($b);
        if (!in_array($b['action'], ['redact', 'block-room', 'shop-creator', 'room-owner'], true) || !$this->id($b['roomId'] ?? null, 'room')) return [422, ['code' => 'INVALID_REQUEST']];
        $room = rawurlencode($b['roomId']);
        if ($b['action'] === 'shop-creator') { // 쇼핑 서버가 톡 가게를 등록할 때: 방을 만든 사람과 방 종류만 알려 준다
            [$s, $r] = $this->call('GET', '/_synapse/admin/v1/rooms/' . $room);
            if ($s === 404) return [404, ['code' => 'NOT_FOUND']];
            if ($s !== 200 || !is_string($r['creator'] ?? null)) return [502, ['code' => 'MATRIX_ERROR']];
            return [200, ['roomId' => $b['roomId'], 'creator' => $r['creator'], 'room_type' => is_string($r['room_type'] ?? null) ? $r['room_type'] : '']];
        }
        if ($b['action'] === 'room-owner') { // 쇼핑 서버가 게시판 통계를 보여 주기 전에: 지금 방장인지와 방 종류만 알려 준다
            if (!$this->id($b['userId'] ?? null, 'user')) return [422, ['code' => 'INVALID_REQUEST']];
            [$s, $r] = $this->call('GET', '/_synapse/admin/v1/rooms/' . $room . '/state');
            if ($s === 404) return [404, ['code' => 'NOT_FOUND']];
            if ($s !== 200 || !is_array($r['state'] ?? null)) return [502, ['code' => 'MATRIX_ERROR']];
            return [200, ['roomId' => $b['roomId']] + self::owner($r['state'], $b['userId'])];
        }
        if ($b['action'] === 'block-room') {
            // v1은 동기 종료 API. purge=false로 기록을 보존한다.
            [$s, $r] = $this->call('DELETE', '/_synapse/admin/v1/rooms/' . $room, ['block' => true, 'purge' => false]);
            if ($s !== 200 || !is_array($r) || !isset($r['failed_to_kick_users']) || $r['failed_to_kick_users'] !== []) return [502, ['code' => 'MATRIX_ERROR']];
        } else {
            if (!$this->id($b['eventId'] ?? null, 'event')) return [422, ['code' => 'INVALID_REQUEST']];
            // 관리자라도 이 방에 참가하고 redaction 권한이 있어야 한다. 임의 권한 상승은 하지 않는다.
            [$s] = $this->call('PUT', '/_matrix/client/v3/rooms/' . $room . '/redact/' . rawurlencode($b['eventId']) . '/' . hash('sha256', $nonce), ['reason' => '관리자 조치']);
            if ($s !== 200) return [502, ['code' => 'MATRIX_ERROR']];
        }
        return [200, (object) []];
    }

    /** 방 상태에서 방장(힘 100, 12판부터는 만든 사람도)인지와 방 종류를 읽는다. 나간 사람은 방장이 아니다 */
    private static function owner(array $state, string $user): array
    {
        $create = []; $sender = null; $power = null; $kind = ''; $in = false;
        foreach ($state as $e) {
            if (!is_array($e) || !is_array($e['content'] ?? null)) continue;
            $c = $e['content']; $key = $e['state_key'] ?? null; $type = $e['type'] ?? '';
            if ($type === 'm.room.member' && $key === $user) $in = ($c['membership'] ?? '') === 'join';
            if ($key !== '') continue;
            if ($type === 'm.room.create') { $create = $c; $sender = $e['sender'] ?? null; }
            if ($type === 'm.room.power_levels') $power = $c;
            if ($type === self::KIND && is_string($c['kind'] ?? null)) $kind = $c['kind'];
        }
        if ($kind === '' && is_string($create[self::KIND] ?? null)) $kind = $create[self::KIND];
        $made = $sender === $user || in_array($user, (array) ($create['additional_creators'] ?? []), true);
        $forever = is_numeric($create['room_version'] ?? null) && (int) $create['room_version'] >= 12; // 12판부터 만든 사람의 힘은 줄지 않는다
        $level = $power === null ? ($made ? 100 : 0) : ($power['users'][$user] ?? $power['users_default'] ?? 0);
        return ['owner' => $in && (($forever && $made) || (is_numeric($level) && $level >= 100)), 'kind' => $kind];
    }

    private function call(string $method, string $path, ?array $body = null): array
    {
        return ($this->http)($method, rtrim($this->cfg['synapse'], '/') . $path, $this->cfg['adminToken'], $body, 10);
    }

    private function id(mixed $id, string $kind): bool
    {
        if (!is_string($id) || strlen($id) > 255) return false;
        return preg_match(match ($kind) {
            'room' => '/^![A-Za-z0-9._~-]+(?::[A-Za-z0-9.-]+(?::[0-9]{1,5})?)?$/D',
            'event' => '/^\$[A-Za-z0-9_+\/-]+(?::[A-Za-z0-9.-]+(?::[0-9]{1,5})?)?$/D',
            'user' => '/^@[a-z0-9._=\/-]+:' . preg_quote($this->cfg['serverName'], '/') . '$/D',
        }, $id) === 1;
    }

    private const ALERTS = [
        'new' => ['ko' => '쇼핑몰에 새 주문이 들어왔어요.', 'en' => 'You have a new shop order.', 'ja' => 'ショップに新しい注文が入りました。', 'zh' => '商城有新订单。', 'vi' => 'Cửa hàng có đơn hàng mới.', 'fil' => 'May bagong order sa shop mo.'],
        'cancel' => ['ko' => '취소된 주문이 있어요.', 'en' => 'An order was canceled.', 'ja' => 'キャンセルされた注文があります。', 'zh' => '有订单已取消。', 'vi' => 'Có đơn hàng bị hủy.', 'fil' => 'May nakanselang order.'],
        'return' => ['ko' => '반품 요청이 들어왔어요.', 'en' => 'You have a return request.', 'ja' => '返品の申し込みがあります。', 'zh' => '有退货申请。', 'vi' => 'Có yêu cầu trả hàng.', 'fil' => 'May humihiling ng return.'],
    ];
    /** 앱을 닫은 사장님에게 새 주문, 취소, 반품이 있다고만 알린다. 손님, 상품, 금액은 받지도 보내지도 않는다 */
    private function orderAlert(array $b): array
    {
        if (array_diff(array_keys($b), ['action', 'userId', 'kind']) || !$this->id($b['userId'] ?? null, 'user') || !is_string($b['kind'] ?? null) || !isset(self::ALERTS[$b['kind']])) return [422, ['code' => 'INVALID_REQUEST']];
        if (empty($this->cfg['push']['dir'])) return [503, ['code' => 'DISABLED']];
        [$s, $r] = $this->call('GET', '/_synapse/admin/v1/users/' . rawurlencode($b['userId']) . '/pushers');
        if ($s !== 200 || !is_array($r['pushers'] ?? null)) return [$s === 404 ? 404 : 502, ['code' => 'MATRIX_ERROR']];
        require_once __DIR__ . '/PushGate.php';
        $devices = [];
        foreach (array_slice($r['pushers'], 0, 20) as $p) if (is_array($p) && is_array($p['data'] ?? null)) $devices[] = ['app_id' => $p['app_id'] ?? '', 'pushkey' => $p['pushkey'] ?? null, 'data' => ['text' => self::ALERTS[$b['kind']][$p['lang'] ?? 'ko'] ?? self::ALERTS[$b['kind']]['ko']] + $p['data']];
        if ($devices === []) return [200, ['devices' => 0]];
        [$s] = $this->push()->notify('POST', json_encode(['notification' => ['event_id' => '$order', 'room_id' => 'mall', 'devices' => $devices]], JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE));
        return $s === 200 ? [200, ['devices' => count($devices)]] : [502, ['code' => 'PUSH_ERROR']];
    }

    private function push(): Push { return new Push($this->cfg, null, $this->send); }

    private function sanction(array $b): array
    {
        if (!$this->id($b['userId'] ?? null, 'user') || !in_array($b['kind'] ?? null, ['mute', 'suspend', 'lift'], true)) return [422, ['code' => 'INVALID_REQUEST']];
        [$s, $who] = $this->call('GET', '/_matrix/client/v3/account/whoami');
        if ($s !== 200 || !$this->id($who['user_id'] ?? null, 'user')) return [502, ['code' => 'MATRIX_ERROR']];
        if ($who['user_id'] === $b['userId']) return [403, ['code' => 'SELF_SANCTION']];
        $user = rawurlencode($b['userId']);
        // 존재 확인 없이 v2 PUT을 하면 계정을 만들 수 있으므로 먼저 확인한다.
        [$s, $existing] = $this->call('GET', '/_synapse/admin/v2/users/' . $user);
        if ($s !== 200 || ($existing['name'] ?? null) !== $b['userId']) return [$s === 404 ? 404 : 502, ['code' => 'MATRIX_ERROR']];
        // 확인 필요: Synapse 1.167의 locked 전송 제한과 suspend API 의미·해제 동작을 실서버에서 검증한다.
        // deactivate는 사용하지 않는다. mute/lift의 필드가 무시되면 성공 처리하지 않는다.
        if ($b['kind'] !== 'suspend') {
            $locked = $b['kind'] === 'mute';
            [$s, $r] = $this->call('PUT', '/_synapse/admin/v2/users/' . $user, ['locked' => $locked]);
            if ($s !== 200 || ($r['locked'] ?? null) !== $locked) return [502, ['code' => 'MATRIX_ERROR']];
        }
        if ($b['kind'] !== 'mute') {
            [$s] = $this->call('PUT', '/_synapse/admin/v1/suspend/' . $user, ['suspend' => $b['kind'] === 'suspend']);
            if ($s !== 200) return [502, ['code' => 'MATRIX_ERROR']];
        }
        return [200, (object) []];
    }

    private function status(): array
    {
        // 단일 관리자 API로 얻을 수 없는 오늘 접속 수는 추정하지 않는다.
        $server = ['users' => null, 'activeToday' => null, 'rooms' => null, 'mediaMb' => null, 'version' => null];
        foreach (['users' => '/_synapse/admin/v2/users?from=0&limit=1', 'rooms' => '/_synapse/admin/v1/rooms?from=0&limit=1', 'version' => '/_synapse/admin/v1/server_version'] as $key => $path) {
            try { [$s, $r] = $this->call('GET', $path); } catch (Throwable $e) { error_log('[talk-api] status: ' . get_class($e)); continue; }
            $value = $r[['users' => 'total', 'rooms' => 'total_rooms', 'version' => 'server_version'][$key]] ?? null;
            if ($s === 200 && ($key === 'version' ? is_string($value) : (is_int($value) && $value >= 0))) $server[$key] = $key === 'version' ? LocalHttp::clean($value, 100) : $value;
        }
        // 한 페이지에 전체가 있을 때만 합산한다. 부분 합계를 전체 용량으로 표시하지 않는다.
        try {
            [$s, $r] = $this->call('GET', '/_synapse/admin/v1/statistics/users/media?from=0&limit=100');
            if ($s === 200 && is_array($r['users'] ?? null) && is_int($r['total'] ?? null) && count($r['users']) === $r['total']) {
                $sum = 0;
                foreach ($r['users'] as $u) {
                    if (!is_array($u) || !is_int($u['media_length'] ?? null) || $u['media_length'] < 0) { $sum = null; break; }
                    $sum += $u['media_length'];
                }
                if ($sum !== null) $server['mediaMb'] = round($sum / 1048576, 2);
            }
        } catch (Throwable $e) { error_log('[talk-api] status: ' . get_class($e)); }
        $reports = null;
        try {
            [$s, $r] = $this->call('GET', '/_synapse/admin/v1/event_reports?from=0&limit=100&dir=b');
            if ($s === 200 && is_array($r['event_reports'] ?? null)) {
                $reports = [];
                foreach (array_slice($r['event_reports'], 0, 100) as $row) {
                    if (!is_array($row)) continue;
                    $reports[] = ['at' => is_int($row['received_ts'] ?? null) ? gmdate('Y-m-d\TH:i:s\Z', intdiv($row['received_ts'], 1000)) : null,
                        'roomId' => is_string($row['room_id'] ?? null) ? LocalHttp::clean($row['room_id'], 255) : null,
                        'eventId' => is_string($row['event_id'] ?? null) ? LocalHttp::clean($row['event_id'], 255) : null,
                        'reporter' => is_string($row['user_id'] ?? null) ? LocalHttp::clean($row['user_id'], 255) : null,
                        'sender' => is_string($row['sender'] ?? null) ? LocalHttp::clean($row['sender'], 255) : null,
                        'reason' => is_string($row['reason'] ?? null) ? LocalHttp::clean($row['reason'], 1000) : null];
                }
            }
        } catch (Throwable $e) { error_log('[talk-api] status: ' . get_class($e)); }
        try { if ($rooms = RoomReport::rows($this->cfg['talkAdmin']['dir'] ?? '')) $reports = array_merge($rooms, $reports ?? []); } catch (Throwable $e) { error_log('[talk-api] status: ' . get_class($e)); }
        return ['server' => $server, 'reports' => $reports];
    }

    private function nonce(string $nonce, int $signedAt, int $now, string $dir): bool
    {
        LocalHttp::directory($dir);
        $h = @fopen($dir . '/nonces.json', 'c+');
        if ($h === false) throw new RuntimeException('STORAGE');
        try {
            if (!flock($h, LOCK_EX)) throw new RuntimeException('STORAGE');
            $raw = stream_get_contents($h);
            $rows = $raw === '' ? [] : json_decode($raw, true, 8, JSON_THROW_ON_ERROR);
            if (!is_array($rows)) throw new RuntimeException('STORAGE');
            foreach ($rows as $key => $expires) {
                if (!is_int($expires)) throw new RuntimeException('STORAGE');
                if ($expires < $now) unset($rows[$key]);
            }
            $key = hash('sha256', $nonce);
            if (isset($rows[$key])) return false;
            $rows[$key] = max($now, $signedAt) + 60;
            LocalHttp::write($h, $rows);
            return true;
        } finally { flock($h, LOCK_UN); fclose($h); }
    }
}
