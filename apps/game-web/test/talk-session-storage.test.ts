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

test('로그인 유지: PIN을 켰거나 유지를 끄면 탭에만 두고, 로그아웃은 내 로그인만 지운다', async () => {
  const { putSession, savedSession, dropSession, setKeep } = await import('../src/talk/session-storage.ts'), { PIN_KEY } = await import('../src/talk/matrix.ts');
  const make = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } } as Storage; };
  const g = globalThis as Record<string, unknown>, old = [Object.getOwnPropertyDescriptor(g, 'localStorage'), Object.getOwnPropertyDescriptor(g, 'sessionStorage')], local = make(), tab = make();
  Object.defineProperty(g, 'localStorage', { value: local, configurable: true }); Object.defineProperty(g, 'sessionStorage', { value: tab, configurable: true });
  try {
    const s = { userId: '@a:test', token: 'one' };
    assert.ok(putSession(s)); assert.ok(local.getItem('kkb-talk')); assert.equal(tab.getItem('kkb-talk'), null);
    local.setItem(PIN_KEY, '{}'); putSession(s); assert.equal(local.getItem('kkb-talk'), null, 'PIN을 켜면 잠기지 않은 로그인을 남기지 않는다'); assert.ok(tab.getItem('kkb-talk'));
    local.removeItem(PIN_KEY); setKeep(false); putSession(s); assert.equal(local.getItem('kkb-talk'), null); assert.deepEqual(savedSession(), s);
    setKeep(true); putSession({ ...s, token: 'two' }); dropSession('one'); assert.equal(savedSession()?.token, 'two', '다른 탭의 새 로그인은 남긴다'); dropSession('two'); assert.equal(savedSession(), null);
  } finally { ['localStorage', 'sessionStorage'].forEach((k, i) => { if (old[i]) Object.defineProperty(g, k, old[i]!); else delete g[k]; }); }
});
