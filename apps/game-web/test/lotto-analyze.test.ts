import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyze, companions, historyHits, tooConsecutive } from '../src/lotto/analyze.ts';
import type { DrawRow } from '../src/lotto/stats.ts';

const rows: DrawRow[] = [[1, '', 1, 2, 3, 4, 5, 6, 7], [2, '', 1, 10, 20, 30, 40, 45, 2], [3, '', 2, 11, 21, 31, 41, 44, 9]];
test('analyze: 홀짝·구간·연속', () => {
  const a = analyze(rows);
  assert.equal(a.total, 3);
  assert.equal(a.sections.reduce((x, y) => x + y, 0), 18);
  assert.equal(Math.round(a.consecutive * 3), 1);
  assert.equal(a.oddEven.reduce((x, [, v]) => x + v, 0), 3);
});
test('historyHits: 1등·2등·5등', () => {
  assert.deepEqual(historyHits(rows, [1, 2, 3, 4, 5, 6])[0], { rank: 1, round: 1 });
  assert.equal(historyHits(rows, [1, 2, 3, 4, 5, 7])[0]!.rank, 2);
  assert.equal(historyHits(rows, [1, 10, 20, 33, 34, 35])[0]!.rank, 5);
});
test('companions·tooConsecutive', () => {
  assert.deepEqual(companions(rows, 1)[0], [2, 1]); // 1과 같이 나온 번호 중 가장 작은 번호·1회
  assert.equal(tooConsecutive([1, 2, 3, 10, 20, 30], 1), true);
  assert.equal(tooConsecutive([1, 2, 10, 20, 30, 40], 1), false);
});

test('combos counts pairs and triples', async () => {
  const { combos } = await import('../src/lotto/analyze.ts');
  const rows = [[1, '', 1, 2, 3, 4, 5, 6, 7], [2, '', 1, 2, 3, 10, 11, 12, 13]] as never;
  assert.deepEqual(combos(rows, 2, 1)[0], [[1, 2], 2]);
  assert.deepEqual(combos(rows, 3, 1)[0], [[1, 2, 3], 2]);
});

test('haggle: closest target inside range wins', async () => {
  const { simulate, HG } = await import('../src/api/haggle-mock.ts');
  const id = 1000; const t0 = id * HG.periodMs;
  const s0 = simulate(id, t0 + HG.periodMs, []);
  const mid = s0.history[Math.floor(s0.history.length / 2)]![1];
  const e = [{ nick: 'a', target: mid, wide: true, at: t0, me: true, out: false },
    ...Array.from({ length: HG.minPlayers - 1 }, (_, i) => ({ nick: `b${i}`, target: 1, wide: false, at: t0, me: false, out: false }))];
  assert.equal(e.length, 20);
  const s1 = simulate(id, t0 + HG.periodMs, e);
  assert.ok(s1.winner && s1.winner.me && Math.abs(s1.winner.price - mid) <= Math.floor(mid * 20 / 1000));
});

test('haggle: 모집 마감(dropAt)까지 20명이 안 모이면 취소', async () => {
  const { hgCancelled, HG } = await import('../src/api/haggle-mock.ts');
  const dropAt = 60_000, e = (n: number, at = 0) => Array.from({ length: n }, () => ({ nick: 'a', target: 1, wide: false, at, me: false, out: false }));
  assert.equal(HG.minPlayers, 20);
  assert.equal(hgCancelled(e(19), dropAt, dropAt - 1), false, '마감 전에는 모집 중');
  assert.equal(hgCancelled(e(19), dropAt, dropAt), true);
  assert.equal(hgCancelled(e(20), dropAt, dropAt), false);
  assert.equal(hgCancelled([...e(19), ...e(1, dropAt)], dropAt, dropAt), true, '마감 뒤에 온 사람은 세지 않음');
});
