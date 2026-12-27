<?php
declare(strict_types=1);
require_once __DIR__ . '/LocalHttp.php';

/**
 * 아이디나 이름을 정하지 않은 회원에게 보내는 안내 알림의 규칙. 광고가 아니라 계정 안내다.
 * 같은 회원에게는 정한 날수(7~90일)에 한 번만, 낮(한국 시각 오전 9시~밤 9시)에만 보낸다.
 */
final class Nudge
{
    public const FIRST = ['auto' => false, 'days' => 14], MIN_DAYS = 7;
    private const TEXT = ['id' => '까까바톡: 아이디를 아직 정하지 않았어요. 앱을 열어 나만의 아이디를 정해 주세요.', 'name' => '까까바톡: 이름을 아직 정하지 않았어요. 앱을 열어 친구가 알아볼 이름을 적어 주세요.', 'both' => '까까바톡: 아이디와 이름을 아직 정하지 않았어요. 앱을 열어 정해 주세요.'];

    /** 정하지 않은 것. 앱(access-gate.ts)의 autoName·social과 같은 규칙 @return list<'id'|'name'> */
    public static function lacks(string $user, string $name, array $handles): array
    {
        $local = explode(':', substr($user, 1))[0]; $out = [];
        if (preg_match('/^(kakao|naver|google)_/', $local) && !in_array($user, array_column($handles, 'u'), true)) $out[] = 'id';
        if (preg_match('/^\s*(@?(kakao|naver|google)_.*)?$/iu', $name) || mb_strtolower(trim($name)) === $local) $out[] = 'name';
        return $out;
    }
    public static function text(array $lacks): string { return self::TEXT[count($lacks) > 1 ? 'both' : $lacks[0]]; }
    public static function day(int $now): bool { $h = (int) gmdate('G', $now + 9 * 3600); return $h >= 9 && $h < 21; }
    /** 보낸 시각들 @return array<string,int> */
    public static function sent(string $dir): array { $f = "$dir/nudged.json"; return is_file($f) ? json_decode((string) file_get_contents($f), true, 4, JSON_THROW_ON_ERROR)['at'] ?? [] : []; }
    /** 보낼 차례를 맡는다. 두 관리자가 함께 눌러도 한 번만 간다 */
    public static function take(string $dir, string $user, int $days, int $now): bool
    {
        $ok = false;
        LocalHttp::store($dir, 'nudged', ['at' => []], function (array $x) use ($user, $days, $now, &$ok) {
            $ok = ($x['at'][$user] ?? 0) <= $now - $days * 86400; if ($ok) $x['at'][$user] = $now;
            $x['at'] = array_filter($x['at'], fn (int $t) => $t > $now - 100 * 86400); return $x;
        });
        return $ok;
    }
    /** 보내지 못했으면 맡은 차례를 돌려놓아 다시 보낼 수 있게 한다 */
    public static function release(string $dir, string $user): void { LocalHttp::store($dir, 'nudged', ['at' => []], function (array $x) use ($user) { unset($x['at'][$user]); return $x; }); }
    public static function settings(mixed $v): ?array { return is_array($v) && is_bool($v['auto'] ?? null) && is_int($v['days'] ?? null) && $v['days'] >= self::MIN_DAYS && $v['days'] <= 90 ? ['auto' => $v['auto'], 'days' => $v['days']] : null; }
}
