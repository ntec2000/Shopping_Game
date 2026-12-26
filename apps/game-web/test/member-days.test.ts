import assert from 'node:assert/strict';
import test from 'node:test';
import { grid, rankStep } from '../src/pages/member-days.ts';

test('활동 칸은 오늘로 끝나는 84일이고 0보다 큰 날만 센다', () => {
  const g = grid({ today: '2026-12-26', from: '2026-07-01', months: [], rows: [{ date: '2026-12-26', group: 'talk', points: 100 }, { date: '2026-12-25', group: 'talk', points: 1 }, { date: '2026-12-25', group: 'game', points: 24 }, { date: '2026-07-02', group: 'talk', points: 900 }] });
  assert.equal(g.cells.length, 84); assert.equal(g.active, 2);
  assert.deepEqual(g.cells.slice(-3).map((c) => [c.date, c.level]), [['2026-12-24', 0], ['2026-12-25', 1], ['2026-12-26', 4]]);
});
test('다음 계급까지: 유지된 계급은 음수가 되지 않고, 맨 위는 남은 것이 없다', () => {
  const at = [0, 100, 300];
  assert.deepEqual(rankStep({ rank: 1, earned: 200, at }), { part: .5, left: 100 });
  assert.deepEqual(rankStep({ rank: 1, earned: 40, at }), { part: 0, left: 260 });
  assert.deepEqual(rankStep({ rank: 2, earned: 999, at }), { part: 1, left: null });
});
