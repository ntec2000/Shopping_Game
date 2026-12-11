<?php
declare(strict_types=1);

namespace Kkb\Auth;

use Kkb\Http\Request;

/** 사용자 ID는 항상 인증 수단에서 정한다. 요청 본문·쿼리의 사용자 ID는 쓰지 않는다 (IDOR 방지). */
interface Auth
{
    /** @throws \Kkb\Http\ApiError 401 */
    /** @return string 까까바 회원 UUID (CHAR(36)) */
    public function userId(Request $req): string;
}
