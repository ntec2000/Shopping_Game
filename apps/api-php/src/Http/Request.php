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
        if ($basePath !== '' && str_starts_with($uri, $basePath)) $uri = substr($uri, strlen($basePath)) ?: '/';
        $headers = [];
        foreach ($_SERVER as $k => $v) {
            if (str_starts_with($k, 'HTTP_')) $headers[strtolower(str_replace('_', '-', substr($k, 5)))] = (string) $v;
        }
        if (isset($_SERVER['CONTENT_TYPE'])) $headers['content-type'] = (string) $_SERVER['CONTENT_TYPE'];
        $raw = (string) file_get_contents('php://input', false, null, 0, 65536); // 64KB 상한
        return new self(strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET'), $uri, $headers, $raw, $_GET);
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
        if (!is_array($data)) throw ApiError::badRequest('INVALID_JSON', '요청 형식이 올바르지 않아요');
        return $data;
    }
}
