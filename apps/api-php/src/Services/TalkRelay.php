<?php
declare(strict_types=1);

namespace Kkb\Services;

use Kkb\Http\ApiError;

/** 관리자 화면의 톡 관리: 톡 서버의 talk-admin.php에 서명한 요청만 보낸다. 톡 관리자 토큰은 톡 서버 밖으로 나오지 않는다. */
final class TalkRelay
{
    /** 시험에서 바꿔 끼운다: fn(string $url, array $headers, string $body): array{0:int,1:?array} */
    public $fetch = null;

    public function __construct(private readonly string $url, private readonly string $secret) {}

    public function on(): bool
    {
        return strlen($this->secret) >= 32 && preg_match('#^(https://|http://127\.0\.0\.1(:\d+)?/)#D', $this->url) === 1;
    }

    public function call(string $action, array $body = []): array
    {
        if (!$this->on()) throw ApiError::notFound('톡 관리 연결이 아직 설정되지 않았어요');
        $fields = ['redact' => ['roomId', 'eventId'], 'block-room' => ['roomId'], 'sanction' => ['userId', 'kind'], 'status' => []][$action];
        ContextCards::only($body, $fields);
        foreach ($fields as $f) if (!is_string($body[$f] ?? null) || $body[$f] === '' || strlen($body[$f]) > 255) throw ApiError::badRequest('BAD_TALK', '아이디를 다시 확인해 주세요');
        $raw = json_encode(['action' => $action] + $body, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE);
        $time = (string) time(); $nonce = bin2hex(random_bytes(16));
        $headers = ['Content-Type: application/json', "X-KKB-Time: $time", "X-KKB-Nonce: $nonce", 'X-KKB-Sign: ' . hash_hmac('sha256', "$time\n$nonce\n$raw", $this->secret)];
        [$status, $json] = $this->fetch ? ($this->fetch)($this->url, $headers, $raw) : self::post($this->url, $headers, $raw);
        if ($status === 200 && is_array($json)) return $json;
        error_log('[kg-api] 톡 관리 ' . $action . ' 실패 ' . $status . ' ' . substr((string) ($json['code'] ?? ''), 0, 40));
        if ($status === 422) throw ApiError::badRequest('BAD_TALK', '아이디를 다시 확인해 주세요');
        if ($status === 404) throw ApiError::notFound('톡에 없는 아이디예요');
        if ($status === 403) throw ApiError::badRequest('BAD_TALK', '톡 관리자 자신은 막을 수 없어요');
        // 화면은 404를 '준비 중'으로 보여 주므로 연결 실패는 502로 구별한다
        throw new ApiError(502, 'TALK_FAIL', '톡 서버가 처리하지 못했어요. 톡 서버 설정과 기록을 확인해 주세요');
    }

    private static function post(string $url, array $headers, string $raw): array
    {
        $c = curl_init($url);
        curl_setopt_array($c, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $raw, CURLOPT_HTTPHEADER => $headers, CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => false, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_TIMEOUT => 40, CURLOPT_MAXFILESIZE => 1_000_000]);
        $res = curl_exec($c);
        return [(int) curl_getinfo($c, CURLINFO_RESPONSE_CODE), is_string($res) && is_array($j = json_decode($res, true)) ? $j : null];
    }
}
