<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Http\ApiError;

/** 관리자 화면의 톡 관리: 톡 서버의 talk-admin.php에 서명한 요청만 보낸다. 톡 관리자 토큰은 톡 서버 밖으로 나오지 않는다. */
final class TalkRelay
{
    /** 시험에서 바꿔 끼운다: fn(string $url, array $headers, string $body, int $timeout): array{0:int,1:?array} */
    public $fetch = null;

    public function __construct(private readonly string $url, private readonly string $secret) {}

    public function on(): bool
    {
        return strlen($this->secret) >= 32 && preg_match('#^(https://|http://127\.0\.0\.1(:\d+)?/)#D', $this->url) === 1;
    }

    /** 구매 서버는 DB에 연결된 Matrix ID만 넘기고 톡 서버가 방 생성 정보를 확인한다. */
    public function requireShopCreator(string $room, string $matrixUserId): void
    {
        if (strlen($room) > 255 || !preg_match('/^![A-Za-z0-9._~-]+(:[A-Za-z0-9.-]+(:\d{1,5})?)?$/D', $room)) {
            throw ApiError::badRequest('BAD_ROOM', '가게 방 번호를 확인해 주세요');
        }
        if (strlen($matrixUserId) > 255 || !preg_match('#^@[a-z0-9._=/+-]{1,200}:[a-zA-Z0-9.-]+(:\d{1,5})?$#D', $matrixUserId)) {
            throw new ApiError(403, 'TALK_REQUIRED', '톡 계정을 연결해 주세요');
        }
        if (!$this->on()) throw new ApiError(503, 'TALK_DISABLED', '가게 확인 기능이 아직 설정되지 않았어요');
        [$status, $roomInfo] = $this->signedRequest('shop-creator', ['roomId' => $room, 'userId' => $matrixUserId]);
        if ($status === 403 || $status === 404) throw ApiError::notFound();
        if ($status !== 200 || !is_string($roomInfo['creator'] ?? null) || !is_string($roomInfo['room_type'] ?? null)
            || ($roomInfo['roomId'] ?? null) !== $room) {
            throw new ApiError(502, 'TALK_FAIL', '톡 서버에서 가게 정보를 확인하지 못했어요');
        }
        if ($roomInfo['creator'] !== $matrixUserId || $roomInfo['room_type'] !== 'com.kkakkabatalk.shop') throw ApiError::notFound();
    }

    /** 게시판 방의 지금 방장인지(통계 보기). 방을 만든 사람이라도 방장을 넘겼거나 나갔으면 아니다 */
    public function boardOwner(string $room, string $matrixUserId): bool
    {
        if (strlen($room) > 255 || !preg_match('/^![A-Za-z0-9._~-]+(:[A-Za-z0-9.-]+(:\d{1,5})?)?$/D', $room)) throw ApiError::badRequest('BAD_ROOM', '게시판 번호를 확인해 주세요');
        if (!$this->on()) throw new ApiError(503, 'TALK_DISABLED', '게시판 확인 기능이 아직 설정되지 않았어요');
        [$status, $info] = $this->signedRequest('room-owner', ['roomId' => $room, 'userId' => $matrixUserId], 8);
        if ($status === 403 || $status === 404) return false;
        if ($status !== 200 || !is_bool($info['owner'] ?? null) || !is_string($info['kind'] ?? null) || ($info['roomId'] ?? null) !== $room) throw new ApiError(502, 'TALK_FAIL', '톡 서버에서 게시판 정보를 확인하지 못했어요');
        return $info['owner'] && $info['kind'] === 'board';
    }

    public function call(string $action, array $body = []): array
    {
        if (!$this->on()) throw ApiError::notFound('톡 관리 연결이 아직 설정되지 않았어요');
        $fields = ['redact' => ['roomId', 'eventId'], 'block-room' => ['roomId'], 'sanction' => ['userId', 'kind'], 'status' => []][$action];
        ContextCards::only($body, $fields);
        foreach ($fields as $f) if (!is_string($body[$f] ?? null) || $body[$f] === '' || strlen($body[$f]) > 255) throw ApiError::badRequest('BAD_TALK', '아이디를 다시 확인해 주세요');
        [$status, $json] = $this->signedRequest($action, $body);
        if ($status === 200 && is_array($json)) return $json;
        error_log('[kg-api] 톡 관리 ' . $action . ' 실패 ' . $status . ' ' . substr((string) ($json['code'] ?? ''), 0, 40));
        if ($status === 422) throw ApiError::badRequest('BAD_TALK', '아이디를 다시 확인해 주세요');
        if ($status === 404) throw ApiError::notFound('톡에 없는 아이디예요');
        if ($status === 403) throw ApiError::badRequest('BAD_TALK', '톡 관리자 자신은 막을 수 없어요');
        // 화면은 404를 '준비 중'으로 보여 주므로 연결 실패는 502로 구별한다
        throw new ApiError(502, 'TALK_FAIL', '톡 서버가 처리하지 못했어요. 톡 서버 설정과 기록을 확인해 주세요');
    }

    public function orderAlert(string $userId, string $kind): void
    {
        if (!$this->on() || !in_array($kind,['new','cancel','return'],true)) return;
        [$status] = $this->signedRequest('order-alert', compact('userId','kind'), 5);
        if ($status !== 200) error_log('order-alert failed HTTP '.(int)$status);
    }

    private function signedRequest(string $action, array $body, int $timeout = 40): array
    {
        $raw = json_encode(['action' => $action] + $body, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
        $time = (string) time(); $nonce = bin2hex(random_bytes(16));
        $headers = ['Content-Type: application/json', "X-KKB-Time: $time", "X-KKB-Nonce: $nonce", 'X-KKB-Sign: ' . hash_hmac('sha256', "$time\n$nonce\n$raw", $this->secret)];
        return $this->fetch ? ($this->fetch)($this->url, $headers, $raw, $timeout) : self::post($this->url, $headers, $raw, $timeout);
    }

    private static function post(string $url, array $headers, string $raw, int $timeout): array
    {
        $c = curl_init($url);
        curl_setopt_array($c, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $raw, CURLOPT_HTTPHEADER => $headers, CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => false, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_TIMEOUT => $timeout, CURLOPT_MAXFILESIZE => 1_000_000]);
        $res = curl_exec($c);
        return [(int) curl_getinfo($c, CURLINFO_RESPONSE_CODE), is_string($res) && is_array($j = json_decode($res, true)) ? $j : null];
    }
}
