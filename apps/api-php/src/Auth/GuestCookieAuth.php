<?php
declare(strict_types=1);

namespace Kkb\Auth;

use Kkb\Db;
use Kkb\Http\ApiError;
use Kkb\Http\Request;

/**
 * 자체 로그인 (결정 D-2): 서버가 게스트 계정을 만들고 HMAC 서명 쿠키로 식별한다.
 * - 쿠키: kg_sid = {userId}.{version}.{expires}.{hmac}, HttpOnly·Secure·SameSite=Lax
 * - 변경 요청(POST)은 Origin이 허용 출처와 같아야 한다 (CSRF 방지)
 * - kg_accounts.token_version을 올리면 그 계정의 쿠키가 모두 무효
 * 까까바 로그인을 붙일 때는 같은 Auth 인터페이스의 다른 구현으로 바꾸고, linked_member_id로 계정을 잇는다.
 */
final class GuestCookieAuth implements Auth
{
    public const COOKIE = 'kg_sid';
    private const TTL = 365 * 86400;

    public function __construct(
        private readonly Db $db,
        private readonly string $secret,
        private readonly string $allowedOrigin,
        private readonly string $cookiePath = '/',
        private readonly bool $secure = true,
        private readonly bool $matrixRequired = false,
    ) {
        if (strlen($secret) < 32) throw new \RuntimeException('KG_SECRET은 32자 이상이어야 합니다');
    }

    public function userId(Request $req): string
    {
        $this->checkOrigin($req);
        $raw = self::cookie($req->header('cookie') ?? '', self::COOKIE);
        $parts = $raw === null ? [] : explode('.', $raw);
        if (count($parts) !== 4) throw new ApiError(401, 'UNAUTHORIZED', '로그인이 필요해요');
        [$uid, $ver, $exp, $mac] = $parts;
        if (!hash_equals($this->sign("$uid.$ver.$exp"), $mac) || (int) $exp < time()) throw new ApiError(401, 'UNAUTHORIZED', '로그인이 필요해요');
        $acc = $this->db->one('SELECT token_version FROM kg_accounts WHERE user_id = ?', [$uid]);
        if (!$acc || (int) $acc['token_version'] !== (int) $ver) throw new ApiError(401, 'UNAUTHORIZED', '로그인이 필요해요');
        // 통합 인증을 켠 서버에서 톡 로그아웃/계정 전환 후 이전 쇼핑 계정 접근을 막는다.
        if ($this->matrixRequired || $req->header('x-matrix-user') !== null) {
            $linked = $this->db->one('SELECT matrix_id FROM kg_matrix_accounts WHERE user_id = ?', [$uid]);
            if (!$linked || !hash_equals($linked['matrix_id'], $req->header('x-matrix-user') ?? '')) throw new ApiError(401, 'MATRIX_SESSION_MISMATCH', '톡 계정을 다시 연결해 주세요');
        }
        return $uid;
    }

    /** 새 게스트 계정을 만들고 Set-Cookie 값을 돌려준다. @return array{0:string,1:string} */
    public function issue(Request $req): array
    {
        $this->checkOrigin($req, true);
        if ($this->matrixRequired) throw new ApiError(401, 'TALK_LOGIN_REQUIRED', '톡에 로그인한 뒤 이용해 주세요');
        $uid = \Kkb\Services\Game::uuid();
        $this->db->run('INSERT INTO kg_accounts (user_id) VALUES (?)', [$uid]);
        $exp = time() + self::TTL;
        $val = "$uid.1.$exp." . $this->sign("$uid.1.$exp");
        $cookie = sprintf('%s=%s; Path=%s; Max-Age=%d; HttpOnly; SameSite=Lax%s', self::COOKIE, $val, $this->cookiePath, self::TTL, $this->secure ? '; Secure' : '');
        return [$uid, $cookie];
    }

    /** KG_ALLOWED_ORIGIN: 쉼표로 여러 개. https://kkakkaba.com 이면 https://www.kkakkaba.com 도 같이 허용 */
    private function originOk(string $origin): bool
    {
        foreach (array_filter(array_map('trim', explode(',', $this->allowedOrigin))) as $o) {
            $o = rtrim($o, '/');
            $www = preg_replace('#^(https?://)(?!www\.)#', '$1www.', $o);
            if (hash_equals($o, $origin) || hash_equals((string) $www, $origin)) return true;
        }
        return false;
    }

    private function checkOrigin(Request $req, bool $always = false): void
    {
        if ($req->method !== 'POST' && !$always) return;
        $origin = $req->header('origin');
        if ($origin === null || !$this->originOk($origin)) throw new ApiError(403, 'FORBIDDEN_ORIGIN', '허용되지 않은 요청이에요');
    }

    private function sign(string $data): string
    {
        return rtrim(strtr(base64_encode(hash_hmac('sha256', $data, $this->secret, true)), '+/', '-_'), '=');
    }

    /** 검증된 회원 계정에만 호출. 게스트 계정의 잔액이나 소유권은 변경하지 않는다. */
    public function memberCookie(Request $req, string $uid): string
    {
        $this->checkOrigin($req, true);
        $acc = $this->db->one('SELECT token_version FROM kg_accounts WHERE user_id = ?', [$uid]);
        if (!$acc) throw new ApiError(401, 'UNAUTHORIZED', '로그인이 필요해요');
        $ttl = 3600; $exp = time() + $ttl; $ver = (int) $acc['token_version'];
        $val = "$uid.$ver.$exp." . $this->sign("$uid.$ver.$exp");
        return sprintf('%s=%s; Path=%s; Max-Age=%d; HttpOnly; SameSite=Lax%s', self::COOKIE, $val, $this->cookiePath, $ttl, $this->secure ? '; Secure' : '');
    }

    public function requireOrigin(Request $req): void { $this->checkOrigin($req, true); }

    public function logout(Request $req): string
    {
        $this->checkOrigin($req, true);
        try { $uid = $this->userId($req); $this->db->run('UPDATE kg_accounts SET token_version = token_version + 1 WHERE user_id = ?', [$uid]); }
        catch (ApiError $e) { if ($e->status !== 401) throw $e; }
        return sprintf('%s=; Path=%s; Max-Age=0; HttpOnly; SameSite=Lax%s', self::COOKIE, $this->cookiePath, $this->secure ? '; Secure' : '');
    }

    private static function cookie(string $header, string $name): ?string
    {
        foreach (explode(';', $header) as $pair) {
            [$k, $v] = array_pad(explode('=', trim($pair), 2), 2, '');
            if ($k === $name) return $v;
        }
        return null;
    }
}
