<?php
declare(strict_types=1);

namespace Kkb\Auth;

use Kkb\Http\ApiError;
use Kkb\Http\Request;

/** 개발·테스트 전용: Authorization: Bearer dev-{숫자}. KG_ENV=dev일 때만 연결된다 (public/index.php). */
final class DevHeaderAuth implements Auth
{
    public function userId(Request $req): string
    {
        $h = $req->header('authorization') ?? '';
        if (preg_match('/^Bearer dev-(\d{1,12})$/', $h, $m) !== 1) throw new ApiError(401, 'UNAUTHORIZED', '로그인이 필요해요');
        return self::uuidFor((int) $m[1]);
    }

    /** 테스트 번호 → 고정 UUID (예: 1 → 00000000-0000-4000-8000-000000000001) */
    public static function uuidFor(int $n): string
    {
        return sprintf('00000000-0000-4000-8000-%012d', $n);
    }
}
