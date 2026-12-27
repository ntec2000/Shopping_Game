import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('열린 앱 알림 클릭은 같은 앱의 대화방을 연다', async () => {
  const listeners: Record<string, (event: any) => void> = {};
  let destination = '', focused = false, closed = false;
  const client = { url: 'https://example.test/app/#/talk', navigate: async (url: string) => { destination = url; }, focus: async () => { focused = true; } };
  const self = { addEventListener: (name: string, fn: (event: any) => void) => { listeners[name] = fn; }, registration: { scope: 'https://example.test/app/' }, clients: { matchAll: async () => [client], openWindow: async () => { throw new Error('기존 창을 사용해야 함'); } } };
  runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), { self, URL, encodeURIComponent });
  let work: Promise<unknown> | undefined;
  listeners.notificationclick!({ notification: { data: { roomId: '!room:server' }, close: () => { closed = true; } }, waitUntil: (p: Promise<unknown>) => { work = p; } });
  await work;
  assert.equal(destination, 'https://example.test/app/#/talk/r/!room%3Aserver');
  assert.equal(focused, true);
  assert.equal(closed, true);
  listeners.notificationclick!({ notification: { data: { roomId: 'name' }, close: () => {} }, waitUntil: (p: Promise<unknown>) => { work = p; } });
  await work; assert.equal(destination, 'https://example.test/app/#/talk', '아이디·이름 안내도 앱을 연다');
});
