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

test('지문·얼굴로 열기: 기기 비밀이 맞을 때만 열리고, 지원하지 않으면 켜지지 않는다', async () => {
  const { setPin, setPasskey, unlockPasskey, readVault } = await import('../src/talk/pin.ts');
  const s = { userId: '@minsu:kkakkabatalk.test', token: 'syt_test_only' };
  let secret: ArrayBuffer | undefined;
  const cred = () => ({ rawId: new Uint8Array([1, 2, 3]).buffer, getClientExtensionResults: () => ({ prf: { results: { first: secret } } }) });
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { credentials: { create: async () => cred(), get: async () => cred() } } });
  (globalThis as { location?: unknown }).location = { hostname: 'talk.test' };
  await setPin(s, '975310', 1000);
  assert.equal(await setPasskey(s), false); assert.equal(readVault()!.passkey, undefined);
  secret = new Uint8Array(32).fill(7).buffer;
  assert.equal(await setPasskey(s), true); assert.deepEqual(await unlockPasskey(), s);
  secret = new Uint8Array(32).fill(8).buffer; assert.equal(await unlockPasskey(), null);
});
