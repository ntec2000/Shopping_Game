import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isGameKeyboardTarget, normalizeGameKey } from '../src/games/keyboard.ts';

test('방향 패드나 입력창에 포커스하면 게임 키 처리로 버튼 동작을 가로채지 않는다', () => {
  const interactive = { closest: () => ({}) } as unknown as EventTarget;
  const stage = { closest: () => null } as unknown as EventTarget;
  assert.equal(isGameKeyboardTarget(interactive), false);
  assert.equal(isGameKeyboardTarget(stage), true);
  assert.equal(isGameKeyboardTarget(null), true);
});

test('대문자 WASD도 게임 방향키로 인식한다', () => {
  assert.equal(normalizeGameKey('W'), 'w');
  assert.equal(normalizeGameKey('D'), 'd');
  assert.equal(normalizeGameKey('ArrowUp'), 'ArrowUp');
  assert.equal(normalizeGameKey(' '), ' ');
});
