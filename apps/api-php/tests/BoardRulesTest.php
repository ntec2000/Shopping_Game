<?php
declare(strict_types=1);
// 화면에서 둔 기보를 서버 규칙으로 다시 두어 결과가 같은지 본다. DB가 필요 없다.
require __DIR__ . '/../src/autoload.php';

use Kkb\BoardRules;

$pass = 0; $fail = 0;
$check = function (bool $ok, string $name) use (&$pass, &$fail): void { if ($ok) $pass++; else { $fail++; echo "FAIL: $name\n"; } };
$rows = json_decode((string) file_get_contents(__DIR__ . '/board-plays.json'), true, 16, JSON_THROW_ON_ERROR);
$check(count($rows) >= 50 && array_values(array_unique(array_column($rows, 'game'))) === BoardRules::GAMES, '다섯 게임의 기보가 모두 있다');
$t = microtime(true); $slow = 0.0;
foreach ($rows as $i => $x) {
    $at = microtime(true); $r = BoardRules::replay($x['game'], $x['seed'], $x['moves']); $slow = max($slow, microtime(true) - $at);
    $check($r === ['win' => $x['win'], 'score' => $x['score']], "$i {$x['game']} 결과가 화면과 같다");
    $check(BoardRules::replay($x['game'], $x['seed'], array_slice($x['moves'], 0, -1)) === null, "$i 끝나지 않은 판은 받지 않는다");
    $check(BoardRules::replay($x['game'], $x['seed'], [...$x['moves'], end($x['moves'])]) === null, "$i 끝난 뒤의 수는 받지 않는다");
}
$x = $rows[0];
foreach ([[], null, 'x', [[99, 1]], [['1', 1]], [[0.0, 1]], ['a' => $x['moves'][0]], array_fill(0, 801, [0])] as $k => $bad) $check(BoardRules::replay($x['game'], $x['seed'], $bad) === null, "이상한 기보 $k");
$check(BoardRules::replay('chess', 1, $x['moves']) === null, '없는 게임');
$check($slow < 0.5, '한 판 확인이 0.5초 안에 끝난다');
printf("BoardRules: %d passed, %d failed (가장 오래 걸린 판 %.1fms)\n", $pass, $fail, $slow * 1000);
exit($fail ? 1 : 0);
