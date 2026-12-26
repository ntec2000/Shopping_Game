import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdScreen } from '../src/ui/wake-lock.ts';
import { deferred, fakeDocument, flush, globals } from './fake-dom.ts';

test('잠금 대기 중 창을 닫으면 늦은 잠금을 해제한다', async (t) => {
  const wait = deferred<WakeLockSentinel>(), doc = Object.assign(fakeDocument(), { visibilityState: 'visible' });
  let requests = 0, releases = 0;
  globals(t, { document: doc, navigator: { wakeLock: { request: () => { requests++; return wait.promise; } } } });
  const close = holdScreen(); doc.dispatchEvent(new Event('visibilitychange')); close(); close();
  wait.resolve({ release: async () => { releases++; } } as unknown as WakeLockSentinel); await flush();
  doc.dispatchEvent(new Event('visibilitychange')); assert.equal(requests, 1); assert.equal(releases, 1);
});
test('이미 잠근 동안은 재요청하지 않고 해제된 뒤 다시 보이면 요청한다', async (t) => {
  const doc = Object.assign(fakeDocument(), { visibilityState: 'visible' }), lock = { released: false, release: async () => { lock.released = true; } }; let requests = 0;
  globals(t, { document: doc, navigator: { wakeLock: { request: async () => { requests++; return lock; } } } });
  const close = holdScreen(); await flush(); doc.dispatchEvent(new Event('visibilitychange')); assert.equal(requests, 1);
  lock.released = true; doc.dispatchEvent(new Event('visibilitychange')); await flush(); assert.equal(requests, 2); close();
});
