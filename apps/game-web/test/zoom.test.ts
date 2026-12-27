import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fence, MAX, pinch } from '../src/ui/zoom-math.ts';
test('핀치 줌: 손가락 밑의 자리가 그대로 있고, 놓으면 화면 안에 머문다', () => {
  const v = pinch({ s: 1, x: 0, y: 0 }, { x: 50, y: 20 }, { x: 50, y: 20 }, 2); assert.deepEqual(v, { s: 2, x: -50, y: -20 }); assert.equal((50 - v.x) / v.s, 50);
  assert.equal(pinch(v, { x: 0, y: 0 }, { x: 0, y: 0 }, 100).s, MAX); assert.deepEqual(fence({ s: .8, x: 9, y: 9 }, 100, 100, 100, 100), { s: 1, x: 0, y: 0 });
  assert.deepEqual(fence({ s: 2, x: 999, y: -999 }, 300, 200, 300, 600), { s: 2, x: 150, y: 0 }, '세로로 남는 그림은 가운데에 둔다');
});
