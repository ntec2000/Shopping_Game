<?php
declare(strict_types=1);

namespace Kkb\Auth;

use Kkb\Http\ApiError;

/** 운영자가 지정한 단일 서버만 검증한다. 클라이언트 제공 URL과 리디렉션은 사용하지 않는다. */
final class MatrixOpenId
{
    /** $testTransport는 테스트에서만 주입한다. 운영 설정으로 받지 않는다. */
    public function __construct(private readonly string $serverName, private readonly string $baseUrl, private readonly ?\Closure $testTransport = null) {}

    public function validateInput(array $body): string
    {
        if ($this->serverName === '' || $this->baseUrl === '') throw new ApiError(503, 'MATRIX_NOT_CONFIGURED', '톡 계정 연결을 준비 중이에요');
        $url = parse_url($this->baseUrl);
        if (!$url || ($url['scheme'] ?? '') !== 'https' || empty($url['host']) || isset($url['user'], $url['pass']) || isset($url['user']) || isset($url['query']) || isset($url['fragment']) || !in_array($url['path'] ?? '', ['', '/'], true)) {
            throw new ApiError(503, 'MATRIX_NOT_CONFIGURED', '톡 계정 연결 설정을 확인해 주세요');
        }
        if (($body['matrix_server_name'] ?? null) !== $this->serverName || ($body['token_type'] ?? null) !== 'Bearer') throw new ApiError(401, 'MATRIX_INVALID', '톡 인증 정보를 확인해 주세요');
        $token = $body['access_token'] ?? null;
        if (!is_string($token) || strlen($token) < 1 || strlen($token) > 2048 || preg_match('/[\x00-\x20\x7f]/', $token)) throw new ApiError(401, 'MATRIX_INVALID', '톡 인증 정보를 확인해 주세요');
        return $token;
    }

    public function subject(array $response): string
    {
        $sub = $response['sub'] ?? null;
        if (!is_string($sub) || strlen($sub) > 255 || !preg_match('/^@[^\s:]+:(.+)$/D', $sub, $m) || $m[1] !== $this->serverName) throw new ApiError(401, 'MATRIX_INVALID', '톡 인증 정보를 확인해 주세요');
        return $sub;
    }

    public function verify(array $body): string
    {
        $token = $this->validateInput($body);
        if ($this->testTransport !== null) return $this->subject(($this->testTransport)($token));
        if (!function_exists('curl_init')) throw new ApiError(503, 'MATRIX_UNAVAILABLE', '톡 인증 서버에 연결할 수 없어요');
        $ch = curl_init(rtrim($this->baseUrl, '/') . '/_matrix/federation/v1/openid/userinfo?access_token=' . rawurlencode($token));
        $raw = '';
        curl_setopt_array($ch, [CURLOPT_FOLLOWLOCATION => false, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
            CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_TIMEOUT => 8, CURLOPT_SSL_VERIFYPEER => true, CURLOPT_SSL_VERIFYHOST => 2,
            CURLOPT_HTTPHEADER => ['Accept: application/json'], CURLOPT_WRITEFUNCTION => static function ($ch, string $chunk) use (&$raw): int {
                if (strlen($raw) + strlen($chunk) > 8192) return 0;
                $raw .= $chunk; return strlen($chunk);
            }]);
        $ok = curl_exec($ch); $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE); curl_close($ch);
        if ($status === 401 || $status === 403) throw new ApiError(401, 'MATRIX_INVALID', '톡 인증이 만료됐어요. 다시 로그인해 주세요');
        if ($ok === false || $status !== 200) throw new ApiError(503, 'MATRIX_UNAVAILABLE', '톡 인증 서버에 연결할 수 없어요');
        $data = json_decode($raw, true);
        if (!is_array($data)) throw new ApiError(503, 'MATRIX_UNAVAILABLE', '톡 인증 서버 응답을 확인할 수 없어요');
        return $this->subject($data);
    }
}
