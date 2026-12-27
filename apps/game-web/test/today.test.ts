import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kstDay, readToday } from '../src/ui/today-data.ts';

test('오늘의 포인트는 모양이 맞는 줄만 남긴다', () => {
  assert.equal(readToday(null), null); assert.equal(readToday({ day: 'x', resetAt: 1, rows: [] }), null);
  const t = readToday({ day: '2026-12-22', resetAt: 5, rows: [{ id: 'game:race3d', points: 90, hot: true }, { id: 'Bad Id', points: 1 }, { id: 'talk', points: -1 }, { id: 'post', points: 1.5 }, { id: 'news', points: 30 }] });
  assert.deepEqual(t?.rows, [{ id: 'game:race3d', points: 90, hot: true }, { id: 'news', points: 30, hot: false }]);
  assert.equal(kstDay(Date.UTC(2026, 11, 21, 15, 0)), '2026-12-22');
});
