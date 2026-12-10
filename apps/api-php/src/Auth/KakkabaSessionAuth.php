<?php
declare(strict_types=1);

namespace Kkb\Auth;

use Kkb\Http\ApiError;
use Kkb\Http\Request;

/**
 * 운영용 자리: 까까바 앱 로그인 토큰을 검증해 회원 ID를 얻는다.
 * 까까바의 토큰 형식(세션 쿠키, JWT, 자체 토큰 테이블)을 아직 모르므로 구현하지 않았다.
 * 정보를 받기 전까지 모든 요청을 401로 거부한다 (안전한 기본값).
 */
final class KakkabaSessionAuth implements Auth
{
    public function userId(Request $req): string
    {
        throw new ApiError(401, 'AUTH_NOT_CONFIGURED', '까까바 로그인 연동이 아직 설정되지 않았어요');
    }
}
