<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';

/**
 * 관리자 2단계 인증: 인증 앱의 6자리 숫자(RFC 6238, SHA-1, 30초). admin-2fa.json은 웹 폴더 밖에만 둔다.
 * 숫자를 맞힌 로그인(토큰의 해시)에만 12시간 동안 열린다. 다시 로그인하면 새로 묻는다.
 * 휴대폰을 잃어버리면 서버 PC에서 끈다: php my-admin.php 2fa-off 아이디
 */
final class TwoStep
{
    private const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', HOURS = 12 * 3600, TRIES = 5, LOCK = 900;

    public static function code(string $secret, int $step): string
    {
        $bits = ''; foreach (str_split($secret) as $c) $bits .= sprintf('%05b', strpos(self::B32, $c));
        $key = ''; foreach (str_split($bits, 8) as $b) if (strlen($b) === 8) $key .= chr((int) bindec($b));
        $h = hash_hmac('sha1', pack('J', $step), $key, true);
        return sprintf('%06d', (unpack('N', substr($h, ord($h[19]) & 15, 4))[1] & 0x7fffffff) % 1_000_000);
    }
    /** @return 'off'|'need'|'ok' */
    public static function state(string $dir, string $user, string $token, int $now): string
    {
        $x = self::edit($dir, fn (array $a) => $a)[$user] ?? null;
        return empty($x['on']) ? 'off' : (($x['pass'][hash('sha256', $token)] ?? 0) > $now ? 'ok' : 'need');
    }
    /** 새 열쇠. 숫자를 한 번 맞혀야 켜진다. 이미 켜져 있으면 null */
    public static function start(string $dir, string $user): ?string
    {
        $s = ''; for ($i = 0; $i < 32; $i++) $s .= self::B32[random_int(0, 31)];
        $x = self::edit($dir, function (array $a) use ($user, $s) { if (empty($a[$user]['on'])) $a[$user] = ['s' => $s] + ($a[$user] ?? []); return $a; });
        return empty($x[$user]['on']) ? $s : null;
    }
    /** 숫자 확인. 같은 숫자는 한 번만 쓴다. 다섯 번 틀리면 15분 쉰다. @return 'ok'|'bad'|'wait'|'none' */
    public static function check(string $dir, string $user, string $token, mixed $code, int $now): string
    {
        $r = 'none';
        self::edit($dir, function (array $a) use ($user, $token, $code, $now, &$r) {
            $x = $a[$user] ?? null; if (!isset($x['s'])) return $a;
            if (($x['until'] ?? 0) > $now) { $r = 'wait'; return $a; }
            $r = 'bad'; $step = intdiv($now, 30);
            if (is_string($code) && preg_match('/^\d{6}$/D', $code)) foreach ([$step - 1, $step, $step + 1] as $t) if ($t > ($x['last'] ?? 0) && hash_equals(self::code($x['s'], $t), $code)) { $r = 'ok'; $x['last'] = $t; break; }
            if ($r === 'ok') { $x['on'] ??= $now; $x['bad'] = 0; $x['pass'] = array_filter($x['pass'] ?? [], fn ($t) => $t > $now) + [hash('sha256', $token) => $now + self::HOURS]; }
            elseif (($x['bad'] = ($x['bad'] ?? 0) + 1) >= self::TRIES) { $x['bad'] = 0; $x['until'] = $now + self::LOCK; }
            $a[$user] = $x; return $a;
        });
        return $r;
    }
    /** 2단계 인증을 처음 켠(숫자를 처음 맞힌) 시각. 꺼져 있으면 null */
    public static function since(string $dir, string $user): ?int { $x = self::edit($dir, fn (array $a) => $a)[$user] ?? null; return is_int($x['on'] ?? null) ? $x['on'] : null; }
    public static function off(string $dir, string $user): void { self::edit($dir, function (array $a) use ($user) { unset($a[$user]); return $a; }); }
    private static function edit(string $dir, callable $f): array { return LocalHttp::store($dir, 'admin-2fa', [], $f); }
}
