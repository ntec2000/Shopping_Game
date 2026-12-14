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
