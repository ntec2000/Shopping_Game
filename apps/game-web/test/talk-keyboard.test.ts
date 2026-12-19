import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cancelReplyKey, messageLengthHint, sendMessageKey } from '../src/talk/keyboard.ts';

test('Escape로 답장 취소, 한글 조합 중에는 입력만 취소', () => {
  assert.equal(cancelReplyKey({ key: 'Escape', isComposing: false }, true), true);
  assert.equal(cancelReplyKey({ key: 'Escape', isComposing: true }, true), false);
  assert.equal(cancelReplyKey({ key: 'Escape', isComposing: false }, false), false);
  assert.equal(cancelReplyKey({ key: 'Enter', isComposing: false }, true), false);
});

test('입력 제한이 가까워지면 남은 길이를 안내한다', () => {
  assert.equal(messageLengthHint('a'.repeat(3799)), '');
  assert.equal(messageLengthHint('a'.repeat(3800)), '메시지 200자 남음');
  assert.equal(messageLengthHint('😀'.repeat(2000)), '메시지 0자 남음');
});

test('톡 키보드 전송은 조합 및 줄바꿈을 존중한다', () => {
  const key = { key: 'Enter', isComposing: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false };
  assert.equal(sendMessageKey(key, true), true);
  assert.equal(sendMessageKey(key, false), false);
  assert.equal(sendMessageKey({ ...key, ctrlKey: true }, false), true);
  assert.equal(sendMessageKey({ ...key, metaKey: true }, false), true);
  assert.equal(sendMessageKey({ ...key, altKey: true, ctrlKey: true }, false), false);
  assert.equal(sendMessageKey({ ...key, shiftKey: true }, true), false);
  assert.equal(sendMessageKey({ ...key, isComposing: true }, true), false);
});
