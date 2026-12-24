<?php
declare(strict_types=1);

namespace Kkb\Http;

final class Request
{
    /** @param array<string,string> $headers 소문자 키 */
    public function __construct(
        public readonly string $method,
        public readonly string $path,
        public readonly array $headers,
        public readonly string $rawBody,
        public readonly array $query = [],
    ) {}

    public static function fromGlobals(string $basePath): self
    {
        $uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
        $basePath = rtrim($basePath, '/');
        if ($basePath !== '' && ($uri === $basePath || str_starts_with($uri, $basePath . '/'))) {
            $uri = substr($uri, strlen($basePath)) ?: '/';
        }
        $headers = [];
        foreach ($_SERVER as $k => $v) {
            if (str_starts_with($k, 'HTTP_')) $headers[strtolower(str_replace('_', '-', substr($k, 5)))] = (string) $v;
        }
        if (isset($_SERVER['CONTENT_TYPE'])) $headers['content-type'] = (string) $_SERVER['CONTENT_TYPE'];
        // 본문 상한: 관리자와 쇼핑몰의 사진 올리기(3MB 사진 → base64 약 4MB)만 5MB, 쇼핑몰 상품(상세 페이지 200KB) 600KB, 나머지 64KB. 넘으면 자르지 않고 413
        $limit = self::bodyLimit($uri);
        $raw = (string) file_get_contents('php://input', false, null, 0, $limit + 1);
        if (strlen($raw) > $limit) throw new ApiError(413, 'BODY_TOO_LARGE', '요청이 너무 커요');
        return new self(strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET'), $uri, $headers, $raw, $_GET);
    }

    public static function bodyLimit(string $path): int
    {
        return match (true) {
            in_array(rtrim($path,'/'), ['/v1/mall/bulk/items','/v1/mall/bulk/shipments'], true) => 5*1024*1024,
            rtrim($path,'/') === '/v1/mall/jobs' => 900_000, // 일 줄은 표를 한 칸에 통째로 저장한다: 운영 DB의 한 번 보내기 한도(1MB) 아래
            str_starts_with($path, '/v1/admin/'), rtrim($path, '/') === '/v1/mall/photos', rtrim($path, '/') === '/v1/shop-docs' => 5_000_000, rtrim($path, '/') === '/v1/mall/items' => 600_000, rtrim($path, '/') === '/v1/mall/review/videos' => 1_500_000 /* 영상 1MB 조각 */, default => 65_536 };
    }

    public function header(string $name): ?string { return $this->headers[strtolower($name)] ?? null; }

    /** @return array<string,mixed> */
    public function json(): array
    {
        if ($this->rawBody === '') return [];
        try {
            $data = json_decode($this->rawBody, true, 16, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            throw ApiError::badRequest('INVALID_JSON', '요청 형식이 올바르지 않아요');
        }
        // PHP의 연관 배열 변환은 {}와 []를 모두 배열로 바꾸므로 원래 최상위 형식도 확인한다.
        if (!is_array($data) || !str_starts_with(ltrim($this->rawBody), '{')) throw ApiError::badRequest('INVALID_JSON', '요청 형식이 올바르지 않아요');
        return $data;
    }
}
