import { test } from 'node:test';
import assert from 'node:assert/strict';

test('PIN으로 빠르게 열기: 맞으면 열리고, 5번 틀리면 잠기고, 10번이면 지운다', async () => {
  const mem = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
  const { setPin, unlock, readVault } = await import('../src/talk/pin.ts');
  const s = { userId: '@minsu:kkakkabatalk.test', token: 'syt_test_only' };
  await setPin(s, '975310', 1000);
  assert.ok(![...mem.values()].join().includes(s.token), '토큰은 그대로 저장하지 않는다');
  assert.deepEqual(await unlock('975310', 0), { session: s });
  let now = 0, last;
  for (let i = 0; i < 10; i++) { last = await unlock('975311', now); now += 2 * 3_600_000; if (i === 4) assert.ok('waitMs' in last && last.waitMs > 0); }
  assert.deepEqual(last && 'left' in last && last.left, 0); assert.equal(readVault(), null);
});
