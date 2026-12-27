import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canStartMessageSend, messageAttemptKey, shouldClearSentDraft } from '../src/talk/message-attempt.ts';

test('톡 재시도는 방·본문·답장 대상이 모두 같을 때만 같다', () => {
  const original = messageAttemptKey('!room', '안녕', '$a');
  assert.equal(original, messageAttemptKey('!room', '안녕', '$a'));
  assert.notEqual(original, messageAttemptKey('!room', '안녕', '$b'));
  assert.notEqual(original, messageAttemptKey('!room', '안녕'));
  assert.notEqual(original, messageAttemptKey('!other', '안녕', '$a'));
});

test('전송 중이거나 빈 메시지는 새 거래를 시작하지 않는다', () => {
  assert.equal(canStartMessageSend(true, '다른 메시지'), false);
  assert.equal(canStartMessageSend(false, '  '), false);
  assert.equal(canStartMessageSend(false, '안녕'), true);
});

test('전송 대기 중 바뀐 임시 글은 공백만 달라도 보존한다', () => {
  assert.equal(shouldClearSentDraft('안녕', '안녕'), true);
  assert.equal(shouldClearSentDraft(' 안녕', '안녕'), false);
  assert.equal(shouldClearSentDraft('안녕 다음 글', '안녕'), false);
});
