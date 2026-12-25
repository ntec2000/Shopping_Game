import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cardId, deal, HWATU, replay, settle, type Hw, type Level, type Step } from '../src/games/gostop-rules.ts';
import { dealKoi, koiPoints, replayKoi, settleKoi, yaku } from '../src/games/koikoi-rules.ts';
import { addResult, gostopResult, koiResult, noStat, readStat } from '../src/games/hwatu-stat.ts';

interface V { game: 'matgo' | 'gostop' | 'koikoi'; level: Level; first: number; mult: number; deck: number[]; steps: Step[]; winner: number; points: number; marks: string[] }
const all = JSON.parse(readFileSync(new URL('../../api-php/tests/hwatu-vectors.json', import.meta.url), 'utf8')) as V[];
const C = (...ids: number[]): Hw[] => ids.map((i) => HWATU[i]!);

test('화투 시험 자료 450판: 서버와 같은 결과', () => {
  assert.equal(all.length, 450);
  for (const [i, v] of all.entries()) {
    const cards = C(...v.deck), r = v.game === 'koikoi' ? koiResult(replayKoi(dealKoi(cards, v.first, v.level), v.steps)) : gostopResult(replay(deal(cards, v.game === 'matgo' ? 2 : 3, v.first, v.mult, v.level), v.steps));
    assert.deepEqual([r.winner, r.points, r.marks], [v.winner, v.points, v.marks], `${i} ${v.game}`);
  }
});
test('이어하기: 어디서 끊겨도 같은 자리로 돌아온다', () => {
  for (const v of all.filter((x) => x.game !== 'koikoi').slice(0, 40)) {
    const start = () => deal(C(...v.deck), v.game === 'matgo' ? 2 : 3, v.first, v.mult, v.level), half = v.steps.slice(0, v.steps.length >> 1), a = replay(start(), half);
    if (a.winner !== null) continue; // 처음부터 총통
    assert.equal(a.ask ?? a.turn, 0); replay(a, v.steps.slice(half.length)); assert.deepEqual(a, replay(start(), v.steps));
  }
  const v = all.find((x) => x.game === 'matgo' && x.steps.length > 3)!; assert.throws(() => replay(deal(C(...v.deck), 2, v.first, 1, v.level), [1]));
});
test('멍박은 두 배, 나가리 다음 판도 두 배', () => {
  const g = deal(C(...HWATU.map(cardId).reverse()), 2); g.why = undefined; g.winner = 0; g.seats[0]!.pile = C(4, 12, 16, 20, 24, 29, 32); g.seats[1]!.pile = []; g.seats[1]!.go = 0;
  assert.equal(settle(g).base, (5 + 3) * 2); g.mult = 2; assert.equal(settle(g).base, 32); assert.ok(settle(g).marks.includes('멍박'));
});
test('코이코이 약과 두 배', () => {
  assert.deepEqual(yaku(C(0, 8, 28)), [['삼광', 5]]); assert.deepEqual(yaku(C(0, 8, 44)), []); assert.deepEqual(yaku(C(0, 8, 28, 44)), [['비사광', 7]]);
  assert.equal(koiPoints(C(8, 32)), 5); assert.equal(koiPoints(C(8, 32, 28)), 10); assert.equal(koiPoints(C(20, 24, 36)), 5);
  const v = all.find((x) => x.game === 'koikoi' && x.steps.length > 1)!, g = dealKoi(C(...v.deck), 0, 2); g.winner = 0; g.dealt = undefined; g.piles[0] = C(8, 32); assert.equal(settleKoi(g).points, 5); g.koi[1] = 1; assert.equal(settleKoi(g).points, 10); g.piles[0] = C(8, 32, 28); assert.equal(settleKoi(g).points, 40);
});
test('전적은 이긴 판만 연승과 모양에 넣는다', () => {
  let s = addResult(noStat(), { winner: 0, points: 14, marks: ['홍단', '피박'] }); s = addResult(s, { winner: -1, points: 0, marks: [] }); s = addResult(s, { winner: 0, points: 8, marks: ['홍단'] }); s = addResult(s, { winner: 1, points: -20, marks: ['광'] });
  assert.deepEqual(s, { plays: 4, wins: 2, draws: 1, streak: 0, bestStreak: 2, best: 14, marks: { 홍단: 2, 피박: 1 }, recent: [-20, 8, 0, 14] });
  assert.deepEqual(readStat({ plays: -1, wins: 'x', marks: [], recent: ['a', 3] }), { ...noStat(), recent: [3] });
});
