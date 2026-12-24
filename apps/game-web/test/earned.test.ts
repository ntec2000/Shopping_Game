import assert from 'node:assert/strict';
import test from 'node:test';
import { buckets, compare, type Earned } from '../src/stats/earned.ts';
const e: Earned = { today: '2026-03-31', from: '2025-10-01', months: [], rows: [
  { date: '2026-03-31', group: 'talk', points: 5 }, { date: '2026-03-30', group: 'game', points: 7 }, { date: '2026-03-29', group: 'new-name', points: 2 }, { date: '2026-02-28', group: 'video', points: 50 }, { date: '2026-02-10', group: 'post', points: 10 }, { date: '2025-10-01', group: 'daily', points: 1 }] };
test('일·주·월로 묶는다: 주는 월요일부터, 모르는 묶음은 그 밖', () => {
  const d = buckets(e, 'day'), w = buckets(e, 'week'), m = buckets(e, 'month');
  assert.equal(d.length, 14); assert.deepEqual([d.at(-1)!.total, d.at(-2)!.by[2], d.at(-3)!.by[5]], [5, 7, 2]);
  assert.deepEqual([w.at(-1)!.from, w.at(-1)!.total, w.at(-2)!.total], ['2026-03-30', 12, 2]);
  assert.deepEqual([m.length, m[0]!.from, m[0]!.to, m[0]!.total, m.at(-2)!.total, m.at(-1)!.total], [6, '2025-10-01', '2025-10-31', 1, 60, 14]);
});
test('지난달과는 같은 날까지 견준다. 지난달이 짧으면 끝까지', () => {
  assert.deepEqual(compare(e), { now: 14, same: 60, last: 60 });
  assert.deepEqual(compare({ ...e, today: '2026-03-15', rows: e.rows.filter((r) => r.date < '2026-03-16') }), { now: 0, same: 10, last: 60 });
});
