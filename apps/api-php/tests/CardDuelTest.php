<?php
declare(strict_types=1);
// 카드 대전 규칙이 화면(engine.ts)과 같은지: 화면이 만든 판을 다시 돌려 끝 모양과 난수까지 견준다. DB는 쓰지 않는다.
require __DIR__ . '/../src/Services/CardDuelRules.php';
use Kkb\Services\CardDuelRules as R;

$bad = 0; $check = function (bool $ok, string $name) use (&$bad) { if (!$ok) { $bad++; echo "실패: $name\n"; } };
$web = __DIR__ . '/../../game-web/src/games/duel/cards.json';
if (is_file($web)) $check(file_get_contents($web) === file_get_contents(__DIR__ . '/../src/Services/card-duel.json'), '화면과 서버의 카드 목록이 같다');
$decks = R::data()['decks']; $slow = 0;
foreach (json_decode(file_get_contents(__DIR__ . '/duel-cases.json'), true) as $n => $c) {
    $t0 = hrtime(true); $s = R::start($c['seed'], [$c['kind'], $c['foe']], [$decks[$c['kind']], $decks[$c['foe']]], $c['rule']); $i = 0; $ok = true;
    while ($s['win'] === -1 && $ok) $ok = R::play($s, $s['p'] ? R::think($s, $c['level']) : ($c['moves'][$i++] ?? null));
    $slow = max($slow, (hrtime(true) - $t0) / 1e6);
    $end = implode(' ', array_map(fn ($u) => implode(',', [$u['c'], $u['x'], $u['y'], $u['a'], $u['h']]), $s['u']));
    $check($ok && $i === count($c['moves']) && [$s['win'], $s['t'], $end, $s['r']] === [$c['win'], $c['t'], $c['end'], $c['r']], "판 $n (난이도 {$c['level']})");
}
$s = R::start(5, [1, 2], [$decks[1], $decks[2]], 'basic'); $s['p'] = 0;
foreach ([null, 'e', [], ['x'], ['e', 1], ['p', 99, 0, 0], ['p', -1, 2, 3], ['p', 0, 9, 9], ['p', '0', 1, 4], ['m', 1, 2, 0], ['a', 1, 2], ['a', 2, 1], ['r', 50], ['m', 1, 2.0, 3], [['p'], 0, 0, 0]] as $mv) { $c = $s; $check(!R::play($c, $mv) && $c === $s, '틀린 수는 막고 판은 그대로: ' . json_encode($mv)); }
$check(R::deckOk(1, $decks[1]) && !R::deckOk(2, $decks[1]) && !R::deckOk(1, array_slice($decks[1], 1)) && !R::deckOk(1, array_fill(0, 20, 'a1')) && !R::deckOk(1, ['g1', ...array_slice($decks[1], 1)]) && !R::deckOk(4, $decks[1]), '덱 확인');
printf("%s 가장 오래 걸린 판 %.0fms\n", $bad ? "카드 대전 규칙 실패 {$bad}건." : '카드 대전 규칙 통과.', $slow);
exit($bad ? 1 : 0);
