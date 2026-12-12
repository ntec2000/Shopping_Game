<?php
declare(strict_types=1);
// php tests/LottoTest.php — 재미용 번호 뽑기(6/45) 규칙·공정성
require __DIR__ . '/../src/autoload.php';
use Kkb\Lotto;

$fail = 0; $pass = 0;
$check = function (bool $ok, string $name) use (&$fail, &$pass) { if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; } };
$ok = function (array $l): bool { $s = $l; sort($s); return count($l) === 6 && count(array_unique($l)) === 6 && $s === $l && min($l) >= 1 && max($l) <= 45; };
$throws = function (callable $f): bool { try { $f(); return false; } catch (\RangeException) { return true; } };

$good = true; for ($i = 0; $i < 5000; $i++) $good = $good && $ok(Lotto::pickLine());
$check($good, '1~45 중복 없는 6개 오름차순');
$good = true; for ($i = 0; $i < 2000; $i++) { $l = Lotto::pickLine([7, 33], [1, 2, 3, 45]); $good = $good && $ok($l) && in_array(7, $l, true) && in_array(33, $l, true) && !array_intersect($l, [1, 2, 3, 45]); }
$check($good, '반자동 고정·제외');
$check($throws(fn () => Lotto::pickLine([1, 2, 3, 4, 5, 6])) && $throws(fn () => Lotto::pickLine([46])) && $throws(fn () => Lotto::pickLine([5], [5])) && $throws(fn () => Lotto::pickLine([], range(1, 40))), '잘못된 입력 거부');
$good = true; for ($i = 0; $i < 5000; $i++) { $d = Lotto::draw(); $good = $good && $ok($d['main']) && !in_array($d['bonus'], $d['main'], true); }
$check($good, '보너스 번호는 본번호와 다름');
$d = ['main' => [1, 2, 3, 4, 5, 6], 'bonus' => 7];
$check([Lotto::rank([1, 2, 3, 4, 5, 6], $d), Lotto::rank([1, 2, 3, 4, 5, 7], $d), Lotto::rank([1, 2, 3, 4, 5, 8], $d), Lotto::rank([1, 2, 3, 4, 7, 8], $d), Lotto::rank([1, 2, 3, 9, 7, 8], $d), Lotto::rank([1, 2, 10, 9, 7, 8], $d)] === [1, 2, 3, 4, 5, 0], '등수 판정');
$check(Lotto::sample([1, 2, 3], 3, fn ($n) => 0) === [1, 2, 3] && Lotto::sample([1, 2, 3], 3, fn ($n) => $n - 1) === [3, 1, 2], 'TS와 같은 Fisher–Yates 경로');
$N = 60000; $c = array_fill(1, 45, 0);
for ($i = 0; $i < $N; $i++) foreach (Lotto::pickLine() as $n) $c[$n]++;
$e = $N * 6 / 45; $chi = 0.0; foreach ($c as $o) $chi += ($o - $e) ** 2 / $e;
$check($chi < 80, sprintf('카이제곱 균등 (chi2=%.1f)', $chi));

echo "Lotto: $pass passed, $fail failed\n";
exit($fail ? 1 : 0);
