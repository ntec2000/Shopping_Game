<?php
declare(strict_types=1);

namespace Kkb\Http;

final class ClientIp
{
    public static string $trustedProxy = '';

    public static function get(Request $req): string
    {
        $remote = $_SERVER['REMOTE_ADDR'] ?? null;
        if ($remote === null) return (string) ($req->header('x-test-ip') ?? '');
        $remote = (string) $remote;
        $trusted = array_filter(array_map('trim', explode(',', self::$trustedProxy)), static fn (string $ip): bool => $ip !== '');
        if (!in_array($remote, $trusted, true)) return $remote;
        // 프록시가 덧붙인 마지막 주소만 사용한다. 앞의 값은 손님이 위조할 수 있다.
        $forwarded = explode(',', $req->header('x-forwarded-for') ?? '');
        $last = trim($forwarded[count($forwarded) - 1]);
        return filter_var($last, FILTER_VALIDATE_IP) !== false ? $last : $remote;
    }
}
