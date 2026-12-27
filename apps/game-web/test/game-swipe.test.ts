import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SwipeInput, canStartSwipe } from '../src/games/swipe.ts';

test('취소되거나 다른 손가락의 포인터는 게임 입력을 만들지 않는다', () => {
  const swipe = new SwipeInput();
  assert.equal(swipe.up(1, 50, 50), null);
  swipe.down(1, 0, 0);
  assert.equal(swipe.up(2, 50, 0), null);
  swipe.cancel(1);
  assert.equal(swipe.up(1, 50, 0), null);
  swipe.down(3, 0, 0);
  assert.equal(swipe.up(3, 50, 0), 'right');
  swipe.down(4, 0, 0);
  assert.equal(swipe.up(4, 1, 1), 'act');
});

test('보조 버튼과 추가 손가락은 제스처를 시작하지 않는다', () => {
  assert.equal(canStartSwipe({ button: 0, isPrimary: true }), true);
  assert.equal(canStartSwipe({ button: 2, isPrimary: true }), false);
  assert.equal(canStartSwipe({ button: 0, isPrimary: false }), false);
});
