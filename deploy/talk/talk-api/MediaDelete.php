<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';

/**
 * 까까바톡 첨부 원본 삭제 (서버 PC 전용, docs/talk-push-media-design.md 2절).
 * 사용자가 자기 메시지를 지우기 전에 부르면, 그 메시지에 붙은 우리 서버 파일을 Synapse 관리자 API로 지운다.
 * - 화면은 roomId·eventId만 보낸다. 파일 주소는 서버가 이벤트에서 찾는다.
 * - 관리자 토큰은 이 PC의 설정 파일에만 있고, 관리자 API는 127.0.0.1로만 부른다.
 * - 토큰·파일 주소는 기록하지 않는다.
 */
final class MediaDelete
{
    /** @var callable(string $method, string $url, string $token): array{0:int,1:?array} */
    private $http;

    /** @param array{synapse:string, serverName:string, adminToken:string, origin:string, rateDir:string, perMinute?:int} $cfg */
    public function __construct(private readonly array $cfg, ?callable $http = null)
    {
        $this->http = $http ?? [$this, 'curl'];
    }

    /** @return array{0:int,1:array} [HTTP 상태, 응답] */
    public function handle(string $method, array $headers, string $body, string $ip = ''): array
    {
        try {
            if ($method !== 'POST') return [405, self::err('METHOD_NOT_ALLOWED', '허용되지 않는 요청이에요')];
            if (($headers['origin'] ?? '') !== $this->cfg['origin']) return [403, self::err('FORBIDDEN_ORIGIN', '허용되지 않은 요청이에요')];
            if (preg_match('/^Bearer ([\x21-\x7e]{10,512})$/', $headers['authorization'] ?? '', $m) !== 1) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            $tok = $m[1];
            $b = json_decode($body, true);
            $room = is_array($b) ? ($b['roomId'] ?? null) : null;
            $event = is_array($b) ? ($b['eventId'] ?? null) : null;
            // 암호화된 방은 서버가 내용을 못 읽어 화면이 파일 주소를 알려 준다. 지우기 전에 올린 사람이 나인지 서버가 따로 확인한다
            $given = is_array($b) ? ($b['media'] ?? []) : [];
            if (!is_array($given) || !array_is_list($given) || count($given) > 10) return [422, self::err('INVALID_REQUEST', '요청 형식이 올바르지 않아요')];
            if (!is_string($room) || !is_string($event) || strlen($room) > 255 || strlen($event) > 255
                || preg_match('/^![\x21-\x39\x3b-\x7e]+(:[A-Za-z0-9.:\[\]-]+)?$/', $room) !== 1 || preg_match('/^\$[A-Za-z0-9._~+\/=:-]+$/', $event) !== 1) {
                return [422, self::err('INVALID_REQUEST', '요청 형식이 올바르지 않아요')];
            }

            // 로그인 확인 전에도 접속 주소마다 막아 채팅 서버가 가짜 토큰으로 바빠지지 않게 한다
            if (!LocalHttp::perMinute($this->cfg['rateDir'], 'ip:' . $ip, 60, time())) return [429, self::err('RATE_LIMITED', '잠시 후 다시 시도하세요')];
            $base = rtrim($this->cfg['synapse'], '/');
            [$s, $who] = ($this->http)('GET', "$base/_matrix/client/v3/account/whoami", $tok);
            if ($s === 0 || $s >= 500) return [502, self::err('MATRIX_UNREACHABLE', '채팅 서버에 연결하지 못했어요')];
            $me = is_array($who) ? ($who['user_id'] ?? null) : null;
            if ($s !== 200 || !is_string($me)) return [401, self::err('UNAUTHORIZED', '다시 로그인해 주세요')];
            if (!LocalHttp::perMinute($this->cfg['rateDir'], $me, $this->cfg['perMinute'] ?? 10, time())) return [429, self::err('RATE_LIMITED', '잠시 후 다시 시도하세요')];

            [$s, $ev] = ($this->http)('GET', "$base/_synapse/admin/v1/fetch_event/" . rawurlencode($event), $this->cfg['adminToken']);
            if ($s === 0 || $s >= 500) return [502, self::err('MATRIX_UNREACHABLE', '채팅 서버에 연결하지 못했어요')];
            $e = is_array($ev) ? ($ev['event'] ?? null) : null;
            if ($s === 404 || !is_array($e)) return [404, self::err('NOT_FOUND', '메시지를 찾지 못했어요')];
            if ($s !== 200) return [502, self::err('MATRIX_ERROR', '채팅 서버가 요청을 처리하지 못했어요')];
            if (($e['room_id'] ?? null) !== $room || ($e['sender'] ?? null) !== $me) return [403, self::err('NOT_YOURS', '내가 보낸 메시지의 사진만 지울 수 있어요')];

            $deleted = 0;
            $ids = $this->mediaIds(is_array($e['content'] ?? null) ? $e['content'] : []);
            foreach ($given as $u) foreach ($this->mediaIds(['url' => $u]) as $id) if (!in_array($id, $ids, true)) $ids[] = $id;
            foreach ($ids as $id) {
                $url = "$base/_synapse/admin/v1/media/" . rawurlencode($this->cfg['serverName']) . '/' . rawurlencode($id);
                // 전달한 파일도 있으므로 원본과 미리보기의 업로더를 각각 확인한다.
                [$s, $media] = ($this->http)('GET', $url, $this->cfg['adminToken']);
                if ($s !== 200 && $s !== 404) return [502, self::err('MATRIX_ERROR', '사진을 지우지 못했어요. 잠시 후 다시 시도하세요')]; // 누가 올렸는지 모르면 지우지 않고 알린다
                $info = is_array($media) ? ($media['media_info'] ?? null) : null;
                if ($s !== 200 || !is_array($info) || ($info['user_id'] ?? null) !== $me) continue;
                [$s] = ($this->http)('DELETE', $url, $this->cfg['adminToken']);
                if ($s === 200) $deleted++;
                elseif ($s !== 404) return [502, self::err('MATRIX_ERROR', '사진을 지우지 못했어요. 잠시 후 다시 시도하세요')]; // 404는 이미 지워짐
            }
            return [200, ['deleted' => $deleted]];
        } catch (\Throwable $t) {
            error_log('[talk-api] media-delete 실패: ' . get_class($t)); // 메시지에 토큰이 섞일 수 있어 종류만 남김
            return [500, self::err('SERVER_ERROR', '잠시 후 다시 시도하세요')];
        }
    }

    /** 내용에서 우리 서버의 mxc 파일 id만 (원본·미리보기, 암호화 방 포함) @return list<string> */
    public function mediaIds(array $c): array
    {
        $urls = [$c['url'] ?? null, $c['info']['thumbnail_url'] ?? null, $c['file']['url'] ?? null, $c['info']['thumbnail_file']['url'] ?? null];
        $prefix = 'mxc://' . $this->cfg['serverName'] . '/';
        $ids = [];
        foreach ($urls as $u) {
            if (!is_string($u) || !str_starts_with($u, $prefix)) continue;
            $id = substr($u, strlen($prefix));
            if (preg_match('/^[A-Za-z0-9_-]{1,255}$/', $id) === 1 && !in_array($id, $ids, true)) $ids[] = $id;
        }
        return $ids;
    }

    /** @return array{0:int,1:?array} */
    private function curl(string $method, string $url, string $token): array
    {
        $ch = curl_init($url);
        curl_setopt_array($ch, [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 10, CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS,
            CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $token, 'Content-Type: application/json']]);
        if ($method === 'DELETE') curl_setopt($ch, CURLOPT_POSTFIELDS, '{}');
        $body = curl_exec($ch);
        $status = $body === false ? 0 : (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
        $json = is_string($body) && strlen($body) <= 1_000_000 ? json_decode($body, true) : null;
        return [$status, is_array($json) ? $json : null];
    }

    private static function err(string $code, string $msg): array { return ['code' => $code, 'message' => $msg]; }
}
