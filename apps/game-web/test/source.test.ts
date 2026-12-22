import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bySource } from '../src/market/rules.ts';

test('모은 곳: 사유별 묶기, 쓴 포인트와 30일 지난 것은 빼기', () => {
  const now = Date.parse('2026-12-23T00:00:00Z'), at = (d: number) => new Date(now - d * 86_400_000).toISOString();
  const r = bySource([{ at: at(1), amount: 100, reason: '영상 시청 · 오늘의 영상' }, { at: at(2), amount: 50, reason: '영상 시청' }, { at: at(3), amount: 50, reason: '출석' }, { at: at(1), amount: -500, reason: '할인권 교환' }, { at: at(40), amount: 999, reason: '출석' }], now);
  assert.equal(r.total, 200); assert.deepEqual(r.list, [{ name: '영상 시청', sum: 150, pct: 75 }, { name: '출석', sum: 50, pct: 25 }]);
});
