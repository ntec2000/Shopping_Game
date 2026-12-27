import { test } from 'node:test';
import assert from 'node:assert/strict';
import { widgetSync } from '../src/ui/widget-sync.ts';

const DATA = 'com.kkakkabatalk.widgets', flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
/** 한 기기(box)와 바꿔 가며 로그인하는 계정들 */
function device(box: Record<string, string> = {}) {
  const make = (userId: string) => { const m = new Map<string, unknown>(), me = { ready: true, session: { userId }, account: m, ok: true, sent: 0, async setAccount(k: string, v: object) { me.sent++; if (!me.ok) throw new Error('offline'); m.set(k, v); } }; return me; };
  const d = { box, fails: 0, a: make('@a:x'), b: make('@b:x'), now: null as ReturnType<typeof make> | null };
  const get = (k: string) => box[k] ?? '', put = (k: string, v: string) => { if (v) box[k] = v; else delete box[k]; };
  return { d, s: widgetSync(get, put, () => d.now, () => { d.fails++; }) };
}

test('못 올린 위젯은 새 소식이 없어도 쉬었다가 저절로 올라간다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { d, s } = device(); d.now = d.a; d.a.ok = false;
  s.keep('home', ['clock']); await flush(); assert.equal(d.a.sent, 1); assert.equal(d.fails, 1);
  s.lift(); assert.equal(d.a.sent, 1, '쉬는 동안에는 보내지 않는다');
  t.mock.timers.tick(30_000); await flush(); assert.equal(d.a.sent, 2); assert.equal(d.fails, 1, '알림은 한 번만');
  d.a.ok = true; t.mock.timers.tick(60_000); await flush();
  assert.deepEqual(d.a.account.get(DATA), { home: ['clock'] });
  t.mock.timers.tick(9_000_000); await flush(); assert.equal(d.a.sent, 3, '올린 뒤에는 멈춘다');
});

test('다른 계정이 못 올린 배치는 옮기지도 지우지도 않는다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { d, s } = device(); d.now = d.a; d.a.account.set(DATA, { home: ['news'] }); d.a.ok = false;
  s.keep('home', ['clock']); await flush();
  d.now = d.b; t.mock.timers.tick(30_000); s.lift(); await flush();
  assert.equal(d.b.sent, 0); assert.equal(s.mine(), null);
  s.keep('home', ['lotto']); await flush(); assert.deepEqual(d.b.account.get(DATA), { home: ['lotto'] });
  d.now = d.a; d.a.ok = true; assert.deepEqual(s.mine(), { home: ['clock'] });
  s.lift(); await flush(); assert.deepEqual(d.a.account.get(DATA), { home: ['clock'] });
});

test('예전 이름으로 저장한 배치는 주인에게만 한 번 옮긴다', async () => {
  const mark = device({ 'kkb-widgets': '{"home":["clock"]}', 'kkb-widgets-dirty': '@a:x' });
  mark.d.now = mark.d.b; mark.s.lift(); await flush(); assert.equal(mark.d.b.sent, 0);
  mark.d.now = mark.d.a; mark.s.lift(); await flush(); assert.deepEqual(mark.d.a.account.get(DATA), { home: ['clock'] });
  const reset = device({ 'kkb-widgets': '', 'kkb-widgets-dirty': '@a:x' }); reset.d.a.account.set(DATA, { home: ['news'], me: ['memo'] });
  reset.d.now = reset.d.a; reset.s.lift(); await flush(); assert.deepEqual(reset.d.a.account.get(DATA), {}, '못 올린 처음 배치로도 옮긴다');
  const old = device({ 'kkb-widgets': '{"home":["memo"]}' });
  old.d.now = old.d.a; old.s.lift(); await flush(); assert.deepEqual(old.d.a.account.get(DATA), { home: ['memo'] });
  old.d.now = old.d.b; old.s.lift(); await flush(); assert.equal(old.d.b.sent, 0, '다음 계정에는 넘어가지 않는다');
});

test('올리는 동안 또 바꾸면 마지막 것까지 올리고 멈춘다', async () => {
  const { d, s } = device(); d.now = d.a;
  s.keep('home', ['clock']); s.keep('home', ['memo']); await flush(); await flush();
  assert.deepEqual(d.a.account.get(DATA), { home: ['memo'] }); assert.equal(d.a.sent, 2);
});

test('첫 동기화 전에 바꿔도 다른 화면의 계정 배치는 그대로다', async () => {
  const { d, s } = device(); d.now = d.a; d.a.ready = false;
  s.keep('home', ['clock']); assert.deepEqual(s.mine(), { home: ['clock'] }); assert.equal(d.a.sent, 0);
  d.a.account.set(DATA, { home: ['news'], friends: ['birthday'], me: ['memo'] }); d.a.ready = true;
  assert.deepEqual(s.mine(), { home: ['clock'], friends: ['birthday'], me: ['memo'] });
  s.lift(); await flush(); assert.deepEqual(d.a.account.get(DATA), { home: ['clock'], friends: ['birthday'], me: ['memo'] });
  s.keep('me', null); await flush(); assert.deepEqual(d.a.account.get(DATA), { home: ['clock'], friends: ['birthday'] });
  assert.equal(d.box['kkb-widgets:@a:x:unsent'], undefined);
});

test('처음 배치로를 못 올려도 처음 배치로 보이고, 로그인하지 않으면 기기에만 남는다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { d, s } = device(); s.keep('home', ['memo']); assert.deepEqual(s.mine(), { home: ['memo'] });
  d.now = d.a; d.a.ok = false; d.a.account.set(DATA, { home: ['news'] }); s.keep('home', null); await flush();
  assert.equal(s.mine(), null); d.a.ok = true; t.mock.timers.tick(30_000); await flush(); assert.deepEqual(d.a.account.get(DATA), {});
});
