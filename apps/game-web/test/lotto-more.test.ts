import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX, pickLine, pickSet, rank, secureInt } from '../src/lotto/lotto.ts';
import { drawAfter, drawMissing, lineSummary } from '../src/lotto/analyze.ts';
import { chance, checkLines, emptyTally, play, PRICE, PRIZE, spent, won } from '../src/lotto/sim.ts';
import { scratchCard, SCRATCH_ODDS, tail, ticket, ticketRank } from '../src/lotto/mini.ts';
import { hurryUp } from '../src/lotto/drum.ts';
import type { DrawRow } from '../src/lotto/stats.ts';

const same = (a: number[], b: number[]) => a.filter((n) => b.includes(n)).length;
/** 늘 같은 난수가 나오게 (통계 시험이 가끔 실패하지 않도록) */
const seeded = (x = 7) => (n: number) => { x = (x + 0x6d2b79f5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return Math.floor(((t ^ (t >>> 14)) >>> 0) / 2 ** 32 * n); };

test('여러 줄: 겹치는 번호를 제한하고 고정 번호는 세지 않는다', () => {
  for (const limit of [1, 2, 3]) for (let k = 0; k < 50; k++) {
    const { lines, ok } = pickSet(5, () => pickLine(), limit);
    assert.ok(ok); lines.forEach((a, i) => lines.slice(i + 1).forEach((b) => assert.ok(same(a, b) <= limit)));
  }
  const f = pickSet(5, () => pickLine([7, 8]), 1, [7, 8]);
  assert.ok(f.ok); f.lines.forEach((a, i) => f.lines.slice(i + 1).forEach((b) => assert.ok(same(a, b) <= 3)));
});
test('여러 줄: 맞출 수 없으면 멈추지 않고 알린다', () => {
  const ex = Array.from({ length: 37 }, (_, i) => i + 1); // 8개만 남음
  const r = pickSet(5, () => pickLine([], ex), 1);
  assert.equal(r.ok, false); assert.equal(r.lines.length, 5); r.lines.forEach((l) => assert.equal(l.length, 6));
});
test('난수 묶음: 256개를 넘겨 써도 범위 안에서 고르다', () => {
  const c = new Array<number>(MAX).fill(0), N = 90_000;
  for (let i = 0; i < N; i++) c[secureInt(MAX)]!++;
  assert.ok(c.reduce((s, o) => s + (o - N / MAX) ** 2 / (N / MAX), 0) < 95);
});
test('이론 확률과 당첨금: 확률 합 1, 1,000원마다 500원', () => {
  assert.ok(Math.abs([0, 1, 2, 3, 4, 5].reduce((s, r) => s + chance(r), 0) - 1) < 1e-12);
  assert.ok(Math.abs(PRIZE.reduce((s, p, r) => s + p * chance(r), 0) - PRICE / 2) < .01);
  assert.equal(Math.round(1 / chance(1)), 8_145_060); assert.equal(Math.round(1 / chance(5)), 45);
});
test('모의 추첨: 나온 비율이 이론과 맞고 돈 셈이 맞다', () => {
  const t = emptyTally(); play(t, pickSet(5, () => pickLine([], [], seeded(3))).lines, 200_000, false, seeded());
  assert.equal(t.draws, 200_000); assert.equal(t.games, 1_000_000); assert.equal(t.hits.reduce((a, b) => a + b, 0), t.games);
  assert.ok(Math.abs(t.hits[5]! / t.games / chance(5) - 1) < .05); assert.ok(Math.abs(t.hits[4]! / t.games / chance(4) - 1) < .2);
  assert.equal(spent(t), 1e9); assert.equal(won(t), t.hits.reduce((s, c, r) => s + c * PRIZE[r]!, 0));
});
test('모의 추첨: 등수를 rank와 같게 매기고 1등에서 멈춘다', () => {
  const order = [1, 2, 3, 4, 5, 6, 7].map((n) => n - 1); let i = 0;
  const rng = () => order[i++ % order.length]!;
  const t = emptyTally(), lines = [[1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 7], [1, 2, 3, 4, 5, 45], [1, 2, 3, 4, 40, 41], [1, 2, 3, 40, 41, 42], [1, 2, 40, 41, 42, 43]];
  assert.equal(play(t, lines, 9, true, rng), true); assert.equal(t.draws, 1); assert.deepEqual(t.hits, [1, 1, 1, 1, 1, 1]);
  const d = { main: [1, 2, 3, 4, 5, 6], bonus: 7 };
  assert.deepEqual(checkLines(lines, d).map((r) => r.rank), lines.map((l) => rank(l, d)));
});
test('저장한 번호는 저장한 뒤 처음 열린 추첨과 맞춘다', () => {
  const row = (r: number, d: string): DrawRow => [r, d, 1, 2, 3, 4, 5, 6, 7], rows = [row(3, '2026-12-19'), row(1, '2026-12-05'), row(2, '2026-12-12')];
  assert.equal(drawAfter(rows, '2026-12-08T00:00:00Z')?.[0], 2);
  assert.equal(drawAfter(rows, '2026-12-12T10:59:00Z')?.[0], 2); // 토요일 19:59
  assert.equal(drawAfter(rows, '2026-12-12T11:01:00Z')?.[0], 3); // 토요일 20:01
  assert.equal(drawAfter(rows, '2026-12-25T00:00:00Z'), null);
  assert.equal(drawAfter([row(1, '')], '2026-12-01T00:00:00Z'), null);
});
test('저장한 번호: 처음 열린 회차의 기록이 없으면 다음 회차와 맞추지 않는다', () => {
  const row = (r: number, d: string): DrawRow => [r, d, 1, 2, 3, 4, 5, 6, 7], saved = '2026-12-08T00:00:00Z';
  assert.equal(drawAfter([row(1, '2026-12-05'), row(3, '2026-12-19')], saved), null); // 2회가 빠짐
  assert.equal(drawAfter([row(2, ''), row(3, '2026-12-19')], saved), null); // 2회 날짜가 비어 있음
  assert.equal(drawAfter([row(3, '2026-12-19'), row(2, '2026-12-12')], saved)?.[0], 2);
  assert.equal(drawAfter([row(2, '2026-12-12'), row(3, '2026-12-19')], '2026-12-12T11:00:00Z')?.[0], 3); // 마감 시각 그대로
  assert.equal(drawAfter([row(2, '2026-12-12')], '이상한 값'), null);
  assert.equal(drawMissing([row(3, '2026-12-19')], saved, Date.parse('2026-12-20T00:00:00Z')), true);
  assert.equal(drawMissing([row(1, '2026-12-05')], saved, Date.parse('2026-12-10T00:00:00Z')), false); // 아직 추첨 전
});
test('줄 정보: 저고와 연속 번호', () => {
  const s = lineSummary([1, 2, 22, 23, 40, 45]); assert.equal(s.low, 3); assert.equal(s.high, 3); assert.equal(s.consecutive, 2);
});
test('9칸 긁기: 성공 카드만 같은 공이 3개, 다섯 장에 한 장꼴', () => {
  const rng = seeded(); let win = 0; const N = 20_000;
  for (let i = 0; i < N; i++) {
    const c = scratchCard(rng), m = new Map<number, number>(); c.cells.forEach((n) => m.set(n, (m.get(n) ?? 0) + 1));
    assert.equal(c.cells.length, 9); const three = [...m].filter(([, k]) => k >= 3);
    if (c.hit) { win++; assert.deepEqual(three, [[c.hit, 3]]); } else assert.equal(three.length, 0);
  }
  assert.ok(Math.abs(win / N - 1 / SCRATCH_ODDS) < .015);
});
test('조·번호: 끝자리부터 맞춘 등수', () => {
  const w = { group: 3, digits: [1, 2, 3, 4, 5, 6] }, r = (group: number, ...digits: number[]) => ticketRank({ group, digits }, w);
  assert.equal(r(3, 1, 2, 3, 4, 5, 6), 1); assert.equal(r(1, 1, 2, 3, 4, 5, 6), 2); assert.equal(r(3, 0, 2, 3, 4, 5, 6), 3);
  assert.equal(r(3, 0, 0, 0, 0, 0, 6), 7); assert.equal(r(3, 1, 2, 3, 4, 5, 0), 0); assert.equal(tail([1, 2, 3, 4, 0, 6], w.digits), 1);
  for (let i = 0; i < 500; i++) { const t = ticket(); assert.ok(t.group >= 1 && t.group <= 5 && t.digits.length === 6 && t.digits.every((d) => d >= 0 && d <= 9)); }
});
test('바로 보기: 기다리던 것과 남은 것이 곧바로 끝나고, 다시 시작하면 다시 기다린다', async () => {
  const q = hurryUp(), t0 = Date.now(), a = q.wait(5000); q.now(); await a; await q.wait(5000); assert.ok(Date.now() - t0 < 500);
  q.start(); const t1 = Date.now(); await q.wait(40); assert.ok(Date.now() - t1 >= 35);
});
