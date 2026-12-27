import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quietNow, readQuiet, readShop } from '../src/talk/app/shop.ts';

test('한가한 시간 할인: 고르기와 지금 할인 중인지(KST)', () => {
  assert.equal(readQuiet({ from: '17:00', to: '14:00', off: 10, days: [1] }), null);
  assert.equal(readQuiet({ from: '14:00', to: '17:00', off: 70, days: [1] }), null);
  assert.equal(readQuiet({ from: '14:00', to: '17:00', off: 10, days: [] }), null);
  const q = readQuiet({ from: '14:00', to: '17:00', off: 10, days: [3, 3, 9, 2] })!; assert.deepEqual(q.days, [2, 3]);
  assert.equal(quietNow(q, Date.parse('2026-12-23T06:30:00Z')), true); // 수요일 15:30 KST
  assert.equal(quietNow(q, Date.parse('2026-12-23T08:00:00Z')), false); // 17:00 KST 끝
  assert.equal(quietNow(q, Date.parse('2026-12-24T06:30:00Z')), false); // 목요일
  assert.deepEqual(readShop({ cat: 'food', quiet: { from: '14:00', to: '17:00', off: 10, days: [1] } })?.quiet, { from: '14:00', to: '17:00', off: 10, days: [1] });
});
