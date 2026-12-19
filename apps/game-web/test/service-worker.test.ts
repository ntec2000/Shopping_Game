import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('서비스 워커는 다른 서비스의 캐시를 삭제하지 않는다', async () => {
  const listeners: Record<string, (event: { waitUntil: (p: Promise<unknown>) => void }) => void> = {};
  const deleted: string[] = [];
  let claimed = false;
  const code = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), now = /const V = '([^']+)'/.exec(code)![1]!;
  const self = { addEventListener: (name: string, fn: typeof listeners[string]) => { listeners[name] = fn; }, clients: { claim: () => { claimed = true; } } };
  const caches = { keys: async () => ['kkb-v13', now, 'other-app-cache'], delete: async (name: string) => { deleted.push(name); } };
  runInNewContext(code, { self, caches });
  let pending: Promise<unknown> | undefined;
  listeners.activate!({ waitUntil: (p) => { pending = p; } });
  await pending;
  assert.deepEqual(deleted, ['kkb-v13']);
  assert.equal(claimed, true);
});
