/** 화투 규칙의 시험 자료를 만든다: node scripts/hwatu-vectors.ts. 화면과 서버가 같은 판을 똑같이 두는지 보는 데 쓴다 */
import { writeFileSync } from 'node:fs';
import { answer, badDeal, canBomb, canShake, choices, deal, flipChoices, HWATU, cardId, play, think, toStep, wantsGo, type Move, type Step } from '../src/games/gostop-rules.ts';
import { answerKoi, badKoi, dealKoi, koiChoices, koiFlip, koiStep, playKoi, thinkKoi, wantsKoi, type KoiMove } from '../src/games/koikoi-rules.ts';
import { gostopResult, koiResult } from '../src/games/hwatu-stat.ts';

let seed = 20261225; const rnd = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
const out: unknown[] = [];
for (let n = 0; out.length < 450; n++) {
  const cards = [...HWATU]; for (let i = 47; i > 0; i--) { const j = rnd(i + 1); [cards[i], cards[j]] = [cards[j]!, cards[i]!]; }
  const game = (['matgo', 'gostop', 'koikoi'] as const)[n % 3]!, level = (1 + rnd(2)) as 1 | 2, first = rnd(game === 'gostop' ? 3 : 2), mult = [1, 1, 2, 4][rnd(4)]!, steps: Step[] = [];
  let r;
  if (game === 'koikoi') {
    const g = dealKoi(cards, first, level); if (badKoi(g)) continue;
    while (g.winner === null) {
      if ((g.ask ?? g.turn) !== 0) { if (g.ask !== null) answerKoi(g, wantsKoi(g)); else playKoi(g, thinkKoi(g)); continue; }
      if (g.ask === 0) { const v = rnd(2); steps.push(v); answerKoi(g, v === 1); continue; }
      const card = rnd(g.hands[0].length), m: KoiMove = { card }, two = koiChoices(g, g.hands[0][card]!); if (two.length) m.pick = two[rnd(2)]!.i; const f = koiFlip(g, m); if (f.length) m.flip = f[rnd(2)]!.i;
      steps.push(koiStep(g, m)); playKoi(g, m);
    }
    r = koiResult(g);
  } else {
    const g = deal(cards, game === 'matgo' ? 2 : 3, first, mult, level); if (badDeal(g)) continue;
    while (g.winner === null) {
      if ((g.ask ?? g.turn) !== 0) { if (g.ask !== null) answer(g, wantsGo(g)); else play(g, think(g)); continue; }
      if (g.ask === 0) { const v = rnd(3) ? 1 : 0; steps.push(v); answer(g, v === 1); continue; }
      // 절반은 컴퓨터처럼, 절반은 아무거나 두어 여러 상황을 만든다
      const m: Move = rnd(2) ? think(g) : { card: g.seats[0]!.hand.length ? rnd(g.seats[0]!.hand.length) : -1 }, x = g.seats[0]!.hand[m.card];
      if (x) { m.bomb = canBomb(g, x) && rnd(4) > 0; m.shake = !m.bomb && canShake(g, x) && rnd(4) > 0; const two = choices(g, x); if (two.length) m.pick = two[rnd(2)]!.i; }
      const f = flipChoices(g, m); if (f.length) m.flip = f[rnd(2)]!.i; steps.push(toStep(g, m)); play(g, m);
    }
    r = gostopResult(g);
  }
  out.push({ game, level, first, mult: game === 'koikoi' ? 1 : mult, deck: cards.map(cardId), steps, winner: r.winner, points: r.points, marks: r.marks });
}
writeFileSync(new URL('../../api-php/tests/hwatu-vectors.json', import.meta.url), `[\n${out.map((x) => JSON.stringify(x)).join(',\n')}\n]\n`);
