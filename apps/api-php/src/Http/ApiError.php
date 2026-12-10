<?php
declare(strict_types=1);

namespace Kkb\Http;

final class ApiError extends \RuntimeException
{
    public function __construct(
        public readonly int $status,
        public readonly string $codeName,
        string $message,
        public readonly ?int $retryAfterMs = null,
    ) {
        parent::__construct($message);
    }

    public static function badRequest(string $code, string $msg): self { return new self(422, $code, $msg); }
    public static function conflict(string $code, string $msg, ?int $retryMs = null): self { return new self(409, $code, $msg, $retryMs); }
    public static function notFound(string $msg = '찾을 수 없어요'): self { return new self(404, 'NOT_FOUND', $msg); }
}
