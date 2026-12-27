import test from 'node:test';
import assert from 'node:assert/strict';
import { fxLevel, lean, reach } from '../src/ui/touch-fx.ts';

test('동작 줄이기와 쉬운 화면은 모두 끄고, 느린 기기는 물결만 남긴다', () => {
  const d = { reduced: false, easy: false };
  assert.equal(fxLevel({ ...d, memory: 8, cores: 8 }), 'all');
  assert.equal(fxLevel({ ...d, memory: 2, cores: 8 }), 'wave');
  assert.equal(fxLevel({ ...d, memory: 4, cores: 2 }), 'wave');
  assert.equal(fxLevel({ ...d, cores: 2 }), 'all'); // 아이폰: 메모리를 알 수 없음
  for (const x of [{ reduced: true, easy: false }, { reduced: false, easy: true }]) assert.equal(fxLevel({ ...x, memory: 8 }), 'off');
});
test('물결은 가장 먼 모서리까지 닿는다', () => {
  assert.equal(reach(30, 40, 0, 0), 50); assert.equal(reach(30, 40, 30, 40), 50); assert.equal(reach(60, 80, 30, 40), 50);
});
test('카드는 누른 쪽으로 기울고 6도를 넘지 않는다', () => {
  assert.deepEqual(lean(100, 100, 50, 50), { rx: 0, ry: 0 });
  assert.deepEqual(lean(100, 100, 100, 0), { rx: 6, ry: 6 });
  assert.deepEqual(lean(100, 100, -500, 900), { rx: -6, ry: -6 });
});
