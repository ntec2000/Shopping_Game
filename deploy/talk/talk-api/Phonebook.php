<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';

/**
 * 전화번호로 친구 찾기. "내 번호를 아는 사람이 나를 찾게" 켠 사람만 찾아진다.
 * 앱은 번호를 sha256으로 바꿔 보내고, 여기서는 서버만 아는 열쇠로 한 번 더 바꿔 켠 사람의 값만 phonebook.json에 둔다. 물어본 번호는 남기지 않는다.
 * 같은 번호를 두 계정이 켜면 누구 것인지 알 수 없어 아무도 찾아 주지 않는다.
 * shortcut: 번호가 본인 것인지는 확인하지 않는다, 문자 인증을 붙이면 해결
 */
final class Phonebook
{
    private const EMPTY = ['key' => '', 'on' => [], 'day' => '', 'asked' => []], DAILY = 3000;

    /** 앱의 hashAddress(kit/contacts2.ts)와 같은 값. $plain은 Person::plain의 결과 */
    public static function hash(string $plain): string
    {
        $p = preg_replace('/^0/', '82', substr(strrchr($plain, "\n"), 1));
        return rtrim(strtr(base64_encode(hash('sha256', "$p msisdn kkakkabatalk-1", true)), '+/', '-_'), '=');
    }
    /** null이면 끈다 */
    public static function set(string $dir, string $me, ?string $hash): void
    {
        if ($hash === null && !is_file("$dir/phonebook.json")) return;
        self::edit($dir, function (array $x) use ($me, $hash) { unset($x['on'][$me]); if ($hash !== null) $x['on'][$me] = hash_hmac('sha256', $hash, $x['key']); return $x; });
    }
    public static function isOn(string $dir, string $me): bool { $f = "$dir/phonebook.json"; return is_file($f) && isset(self::edit($dir, fn (array $x) => $x)['on'][$me]); }

    /** @param list<string> $hashes @return ?array<string,string> 보낸 값 => 아이디. 하루에 찾을 수 있는 수를 넘으면 null */
    public static function find(string $dir, string $me, array $hashes, int $now): ?array
    {
        $ok = false; $day = gmdate('Ymd', $now + 32400);
        $x = self::edit($dir, function (array $x) use ($me, $hashes, $day, &$ok) {
            if ($x['day'] !== $day) { $x['day'] = $day; $x['asked'] = []; }
            $n = ($x['asked'][$me] ?? 0) + count($hashes);
            if ($ok = $n <= self::DAILY) $x['asked'][$me] = $n;
            return $x;
        });
        if (!$ok) return null;
        $many = array_count_values($x['on']); $by = array_flip($x['on']); $out = [];
        foreach ($hashes as $h) { $k = hash_hmac('sha256', $h, $x['key']); if (($many[$k] ?? 0) === 1 && $by[$k] !== $me) $out[$h] = $by[$k]; }
        return $out;
    }
    private static function edit(string $dir, callable $f): array
    {
        return LocalHttp::store($dir, 'phonebook', [], fn (array $x) => $f($x ?: ['key' => bin2hex(random_bytes(32))] + self::EMPTY));
    }
}
