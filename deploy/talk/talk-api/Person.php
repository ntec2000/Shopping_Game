<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';

/**
 * 한 사람 한 계정: 같은 이름과 전화번호로 두 번째 계정을 만들지 못하게 한다.
 * 이름과 전화번호는 저장하지 않고, 서버만 아는 열쇠로 바꾼 값과 계정 아이디만 people.json에 둔다.
 * shortcut: 전화번호가 본인 것인지는 확인하지 않는다(문자 인증을 붙이면 해결). 남이 먼저 쓴 번호는 관리자가 풀어 준다.
 */
final class Person
{
    /** 띄어쓰기, 빼기, 나라 번호(+82)가 달라도 같은 사람으로 본다. 모양이 틀리면 null */
    public static function plain(mixed $name, mixed $phone): ?string
    {
        if (!LocalHttp::text($name, 40) || !LocalHttp::text($phone, 20) || preg_match('/^\+?[\d\s()-]+$/D', $phone) !== 1) return null;
        $n = preg_replace('/[\s\p{Cc}\p{Cf}]+/u', '', class_exists('Normalizer') ? (Normalizer::normalize($name, Normalizer::FORM_KC) ?: $name) : $name);
        $p = preg_replace('/^(?:00)?82(?:\(?0\)?)?(?=\d{8,10}$)/', '0', preg_replace('/\D/', '', $phone));
        return $n === '' || strlen($p) < 8 || strlen($p) > 15 ? null : strtr($n, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') . "\n" . $p;
    }

    /** 내 것으로 적는다. 다른 계정이 이미 쓰면 false. 내가 전에 적은 이름과 번호는 놓는다. $first면 적어 둔 것이 없을 때만 적는다 */
    public static function claim(string $dir, string $plain, string $me, bool $first = false): bool
    {
        $mine = false;
        self::edit($dir, function (array $x) use ($plain, $me, $first, &$mine) {
            if ($first && in_array($me, array_column($x['who'], 'u'), true)) { $mine = true; return $x; }
            $k = hash_hmac('sha256', $plain, $x['key']); $was = $x['who'][$k] ?? null;
            $mine = $was === null || ($was['u'] === null ? $was['not'] !== $me : $was['u'] === $me);
            if (!$mine) return $x;
            $was = array_filter($x['who'], fn ($r) => $r['u'] === $me);
            $back = ($x['gone'][$k] ?? 0) > time() || in_array(true, array_column($was, 'back'), true); // 탈퇴 기록이 남은 이름과 번호로 다시 가입했다(번호를 바꿔 적어도 표시는 이어진다)
            $x['who'] = array_filter($x['who'], fn ($r) => $r['u'] !== $me); $x['who'][$k] = ['u' => $me] + ($back ? ['back' => true] : []);
            return $x;
        });
        return $mine;
    }
    /** 회원이 이름이나 번호를 지웠다: 적어 둔 것을 놓는다. 다시 가입한 계정 표시는 남겨 가입 포인트를 또 받지 못하게 한다 */
    public static function clear(string $dir, string $me): void
    {
        if (!is_file("$dir/people.json")) return;
        self::edit($dir, function (array $x) use ($me) {
            $back = in_array(true, array_column(array_filter($x['who'], fn ($r) => $r['u'] === $me), 'back'), true);
            $x['who'] = array_filter($x['who'], fn ($r) => $r['u'] !== $me); if ($back) $x['who']["back:$me"] = ['u' => $me, 'back' => true];
            return $x;
        });
    }
    /** 이 이름과 번호가 이 계정이 적어 둔 것인지 */
    public static function owns(string $dir, string $plain, string $me): bool
    {
        $x = is_file("$dir/people.json") ? json_decode((string) file_get_contents("$dir/people.json"), true, 8, JSON_THROW_ON_ERROR) : null;
        return $x !== null && ($x['who'][hash_hmac('sha256', $plain, $x['key'])]['u'] ?? null) === $me;
    }
    /**
     * 탈퇴할 때 놓는다. $keepDays > 0이면 이름·번호의 HMAC(서버 비밀값 열쇠)만 그 기간 동안 '탈퇴 기록'으로 남긴다.
     * 원문과 옛 계정 아이디는 남기지 않고, 쓰는 곳은 다시 가입했을 때 가입·초대 포인트를 또 받지 못하게 하는 것 하나다. 기간이 지나면 지운다
     */
    public static function drop(string $dir, string $me, int $keepDays = 0): void
    {
        if (!is_file("$dir/people.json")) return;
        self::edit($dir, function (array $x) use ($me, $keepDays) {
            if ($keepDays > 0) foreach ($x['who'] as $k => $r) if ($r['u'] === $me) $x['gone'][$k] = time() + min($keepDays, 3650) * 86400;
            return ['who' => array_filter($x['who'], fn ($r) => $r['u'] !== $me)] + $x;
        });
    }
    /** 탈퇴 기록이 남은 이름과 번호로 다시 가입한 계정인지 */
    public static function isBack(string $dir, string $me): bool
    {
        $x = is_file("$dir/people.json") ? json_decode((string) file_get_contents("$dir/people.json"), true, 8, JSON_THROW_ON_ERROR) : null;
        foreach ($x['who'] ?? [] as $r) if (($r['u'] ?? null) === $me) return ($r['back'] ?? false) === true;
        return false;
    }
    /** 관리자가 풀어 준다. 풀린 계정은 같은 이름과 번호를 다시 적지 못한다 @return ?string 쓰고 있던 계정 */
    public static function release(string $dir, string $plain): ?string
    {
        $old = null;
        self::edit($dir, function (array $x) use ($plain, &$old) {
            $k = hash_hmac('sha256', $plain, $x['key']); $old = $x['who'][$k]['u'] ?? null;
            if ($old !== null) $x['who'][$k] = ['u' => null, 'not' => $old];
            return $x;
        });
        return $old;
    }
    private static function edit(string $dir, callable $f): void
    {
        LocalHttp::store($dir, 'people', [], function (array $x) use ($f) {
            $x = $f($x ?: ['key' => bin2hex(random_bytes(32)), 'who' => []]);
            if (isset($x['gone'])) { $x['gone'] = array_filter($x['gone'], fn ($until) => $until > time()); if (!$x['gone']) unset($x['gone']); } // 기간이 지난 탈퇴 기록은 지운다
            return $x;
        });
    }
}
