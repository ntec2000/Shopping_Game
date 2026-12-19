import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTalkSession, saveTalkSession } from '../src/talk/session-storage.ts';

test('브라우저 저장소가 차단돼도 세션 저장과 복원은 예외를 던지지 않는다', () => {
  const blocked = (): Storage => { throw new Error('blocked'); };
  assert.equal(loadTalkSession(blocked), null);
  assert.equal(saveTalkSession(blocked, { userId: '@a:test', token: 'fake' }), false);
});

test('장치 ID가 포함된 세션을 복원한다', () => {
  const data = new Map<string, string>();
  const storage = () => ({ getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } }) as Storage;
  const session = { userId: '@a:test', token: 'fake', deviceId: 'D' };
  assert.equal(saveTalkSession(storage, session), true);
  assert.deepEqual(loadTalkSession(storage), session);
});

test('새 세션 저장이 실패하면 복원 가능한 이전 세션을 지운다', () => {
  let value: string | null = JSON.stringify({ userId: '@old:test', token: 'old' });
  const storage = () => ({ getItem: () => value, setItem: () => { throw new Error('quota'); }, removeItem: () => { value = null; } }) as unknown as Storage;
  assert.equal(saveTalkSession(storage, { userId: '@new:test', token: 'new' }), false);
  assert.equal(loadTalkSession(storage), null);
});
