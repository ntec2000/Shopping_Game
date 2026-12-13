<?php
declare(strict_types=1);

namespace Kkb;

/**
 * 재미용 번호 뽑기 (로또 6/45 규칙, 실제 복권·당첨금과 무관). 화면의 src/lotto/lotto.ts와 같은 규칙.
 * 1~45 중복 없는 6개 오름차순, 보너스는 남은 39개 중 1개. random_int(CSPRNG) + Fisher–Yates.
 * 지금은 화면이 기기 안에서 뽑으므로 API에 연결하지 않았다 (서버 추첨이 필요할 때 사용).
 */
final class Lotto
{
    public const MAX = 45;
    public const PICK = 6;

    /** @param list<int> $pool @param ?callable(int):int $rng 0 이상 n 미만 */
    public static function sample(array $pool, int $k, ?callable $rng = null): array
    {
        $rng ??= static fn (int $n): int => random_int(0, $n - 1);
        $a = array_values($pool); $len = count($a);
        if ($k > $len) throw new \RangeException('k');
        for ($i = 0; $i < $k; $i++) { $j = $i + $rng($len - $i); [$a[$i], $a[$j]] = [$a[$j], $a[$i]]; }
        return array_slice($a, 0, $k);
    }

    /** @param list<int> $fixed 꼭 넣을 번호(5개까지) @param list<int> $excluded 뺄 번호 */
    public static function pickLine(array $fixed = [], array $excluded = [], ?callable $rng = null): array
    {
        $fx = array_values(array_unique($fixed)); $ex = array_values(array_unique($excluded));
        foreach ([...$fx, ...$ex] as $n) if (!is_int($n) || $n < 1 || $n > self::MAX) throw new \RangeException('번호는 1~45');
        if (count($fx) > self::PICK - 1) throw new \RangeException('고정 번호는 5개까지');
        if (array_intersect($fx, $ex)) throw new \RangeException('고정과 제외가 겹쳐요');
        $pool = array_values(array_diff(range(1, self::MAX), $fx, $ex));
        if (count($pool) < self::PICK - count($fx)) throw new \RangeException('남은 번호가 부족해요');
        $line = [...$fx, ...self::sample($pool, self::PICK - count($fx), $rng)];
        sort($line);
        return $line;
    }

    /** @return array{main: list<int>, bonus: int} */
    public static function draw(?callable $rng = null): array
    {
        $s = self::sample(range(1, self::MAX), self::PICK + 1, $rng);
        $main = array_slice($s, 0, self::PICK); sort($main);
        return ['main' => $main, 'bonus' => $s[self::PICK]];
    }

    /** 0=낙첨, 1등 6개, 2등 5개+보너스, 3등 5개, 4등 4개, 5등 3개 */
    public static function rank(array $line, array $draw): int
    {
        $hit = count(array_intersect($line, $draw['main']));
        return match (true) { $hit === 6 => 1, $hit === 5 => in_array($draw['bonus'], $line, true) ? 2 : 3, $hit === 4 => 4, $hit === 3 => 5, default => 0 };
    }
}
