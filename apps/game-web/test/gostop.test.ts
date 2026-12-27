import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answer, badDeal, deal, HWATU, play, settle, tally, think, wantsGo, type Game, type Hw } from '../src/games/gostop-rules.ts';

const c = (...ids: string[]): Hw[] => ids.map((x) => { const [m, i] = x.split('-').map(Number); return HWATU.find((h) => h.m === m && h.i === i)!; });
const seat = (hand: Hw[], pile: Hw[] = []) => ({ hand, pile, skip: 0, go: 0, at: 0, shake: 0, stuck: 0 });
const game = (me: Hw[], other: Hw[], floor: Hw[], deck: Hw[], piles: [Hw[], Hw[]] = [[], []]): Game => ({ seats: [seat(me, piles[0]), seat(other, piles[1])], floor, deck, turn: 0, ppeok: {}, winner: null, ask: null, mult: 1, level: 2 });

test('고스톱 점수: 광, 단, 고도리, 쌍피, 국진', () => {
  assert.equal(HWATU.length, 48);
  assert.equal(tally(c('1-0', '3-0', '8-0')).total, 3); assert.equal(tally(c('1-0', '3-0', '12-0')).total, 2, '비광이 끼면 2점');
  assert.equal(tally(c('1-0', '3-0', '8-0', '11-0')).total, 4); assert.equal(tally(c('1-0', '3-0', '8-0', '11-0', '12-0')).total, 15);
  assert.equal(tally(c('1-1', '2-1', '3-1')).total, 3, '홍단'); assert.equal(tally(c('6-1', '9-1', '10-1')).total, 3, '청단'); assert.equal(tally(c('4-1', '5-1', '7-1')).total, 3, '초단');
  assert.equal(tally(c('2-0', '4-0', '8-1')).total, 5, '고도리');
  assert.equal(tally(c('1-2', '1-3', '2-2', '2-3', '3-2', '3-3', '11-2', '12-3')).total, 1, '피 6장과 쌍피 2장은 10장');
  assert.equal(tally(c('1-2', '1-3', '2-2', '2-3', '3-2', '3-3', '4-2', '4-3', '9-0')).total, 1, '국진을 쌍피로');
});
test('고스톱 한 차례: 쪽, 뻑, 따닥, 폭탄, 뻑 먹기', () => {
  let g = game(c('1-0', '2-0'), c('5-0'), c('6-0'), c('7-2', '1-2'), [[], c('10-2')]); assert.deepEqual(play(g, { card: 0 }), ['쪽']); assert.equal(g.seats[0]!.pile.length, 3, '피 한 장을 받는다'); assert.equal(g.seats[1]!.pile.length, 0);
  g = game(c('1-0', '2-0'), c('1-3'), c('1-1', '6-0'), c('7-2', '1-2')); assert.deepEqual(play(g, { card: 0 }), ['뻑']); assert.equal(g.floor.length, 4); assert.equal(g.seats[0]!.pile.length, 0);
  g.seats[1]!.hand.push(...c('3-2')); assert.deepEqual(play(g, { card: 0 }), ['뻑 먹기']); assert.equal(g.seats[1]!.pile.length, 4);
  g = game(c('1-0', '2-0'), c('5-0'), c('1-1', '1-3', '6-0'), c('1-2')); assert.deepEqual(play(g, { card: 0 }), ['따닥']); assert.equal(g.seats[0]!.pile.length, 4);
  g = game(c('1-0', '1-1', '1-2', '2-0'), c('5-0'), c('1-3', '6-0'), c('7-2')); assert.deepEqual(play(g, { card: 0, bomb: true }), ['폭탄']); assert.equal(g.seats[0]!.hand.length, 1); assert.equal(g.seats[0]!.skip, 2); assert.equal(g.seats[0]!.shake, 1);
  g = game(c('1-2', '2-0'), c('5-0'), c('1-0', '1-3', '6-0'), c('7-2')); play(g, { card: 0, pick: 3 }); assert.ok(g.seats[0]!.pile.includes(c('1-3')[0]!) && g.floor.includes(c('1-0')[0]!), '고른 카드를 가져온다');
});
test('고스톱 셈: 고, 피박, 광박, 고박, 총통', () => {
  const g = game(c('2-2'), c('5-0'), [], [], [c('1-0', '3-0', '8-0', '2-0', '4-0', '8-1'), c('5-2')]); g.ask = 0; answer(g, true); assert.equal(g.seats[0]!.go, 1); assert.equal(g.turn, 1);
  g.winner = 0; assert.deepEqual(settle(g), { base: 9, marks: ['1고'], losses: [{ seat: 1, points: 18, marks: ['광박'] }] });
  g.seats[1]!.go = 1; assert.equal(settle(g).losses[0]!.points, 36, '고박');
  g.seats[0]!.go = 3; g.seats[1]!.go = 0; assert.equal(settle(g).base, 22, '3고는 (8+3)의 두 배');
  const four = deal([...c('1-0', '1-1', '1-2', '1-3'), ...HWATU.filter((x) => x.m !== 1)], 2); assert.equal(four.winner, 0); assert.deepEqual(settle(four).marks, ['총통']);
});
test('고스톱: 컴퓨터끼리 두면 늘 끝나고 48장이 그대로 남는다', () => {
  let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647; let won = 0;
  for (let n = 0; n < 600; n++) {
    const d = [...HWATU]; for (let i = 47; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [d[i], d[j]] = [d[j]!, d[i]!]; }
    const g = deal(d, n % 2 ? 2 : 3); if (badDeal(g)) continue; let turns = 0;
    while (g.winner === null) { if (g.ask !== null) answer(g, wantsGo(g)); else play(g, think(g)); assert.ok(++turns < 80); }
    const all = [...g.floor, ...g.deck, ...g.seats.flatMap((s) => [...s.hand, ...s.pile])]; assert.equal(new Set(all).size, 48); assert.equal(all.length, 48);
    if (g.winner >= 0) { won++; assert.ok(settle(g).losses.reduce((a, l) => a + l.points, 0) >= 3); }
  }
  assert.ok(won > 300, `${won}판`);
});
