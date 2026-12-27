import { test } from 'node:test';
import assert from 'node:assert/strict';
/** 브라우저의 기록을 흉내 낸다: 뒤로 가면 popstate, 주소가 바뀌면 hashchange */
const on: Record<string, ((e?: unknown) => void)[]> = {}, fire = (k: string) => (on[k] ?? []).forEach((f) => f());
let list: { state: unknown; hash: string }[] = [{ state: null, hash: '#/club' }], at = 0, left = 0;
const loc = { get hash() { return list[at]!.hash; }, get href() { return `https://x/${list[at]!.hash}`; } };
const go = (to: number) => { if (to < 0) { left++; return; } const was = loc.hash; at = to; fire('popstate'); if (loc.hash !== was) fire('hashchange'); };
const hist = { get state() { return list[at]!.state; }, pushState: (s: unknown, _: string, u?: string) => { list = [...list.slice(0, at + 1), { state: s, hash: u ?? loc.hash }]; at++; }, replaceState: (s: unknown, _: string, u?: string) => { list[at] = { state: s, hash: u ?? loc.hash }; }, back: () => go(at - 1) };
Object.assign(globalThis, { history: hist, location: loc, addEventListener: (k: string, f: () => void) => { (on[k] ??= []).push(f); } });
const click = (hash: string) => { if (hash === loc.hash) return; list = [...list.slice(0, at + 1), { state: null, hash }]; at++; fire('popstate'); fire('hashchange'); };
const { holdBack, startBack } = await import('../src/ui/back.ts');
let warned = 0;

test('안쪽 화면을 바로 열어도 뒤에 첫 화면이 있고, 첫 화면에서는 한 번 알린 뒤에 닫힌다', () => {
  startBack(() => { warned++; }); assert.equal(loc.hash, '#/club');
  hist.back(); assert.equal(loc.hash, '#/'); assert.equal(warned, 0);
  hist.back(); assert.equal(warned, 1); assert.equal(left, 0); hist.back(); assert.equal(left, 1);
  go(1);
});
test('창이 떠 있으면 화면은 그대로 두고 위의 창부터 하나씩 닫는다', () => {
  click('#/me'); const shut: string[] = [];
  holdBack(() => shut.push('설정')); holdBack(() => shut.push('글자 크기'));
  hist.back(); assert.deepEqual(shut, ['글자 크기']); assert.equal(loc.hash, '#/me');
  hist.back(); assert.deepEqual(shut, ['글자 크기', '설정']); assert.equal(loc.hash, '#/me');
  hist.back(); assert.equal(loc.hash, '#/');
});
test('X로 닫은 창의 기록은 뒤로 한 번에 지나친다', () => {
  click('#/me'); holdBack(() => assert.fail('이미 닫힌 창'))(); hist.back(); assert.equal(loc.hash, '#/');
});
test('창에서 다른 화면으로 갔다가 돌아와도 헛걸음이 없다', () => {
  click('#/me'); const off = holdBack(() => {}); off(); click('#/ticker');
  hist.back(); assert.equal(loc.hash, '#/me'); hist.back(); assert.equal(loc.hash, '#/');
});
test('꼭 답해야 하는 창은 뒤로 가도 남는다', () => {
  click('#/me'); let n = 0; const off = holdBack(() => { n++; }, false); hist.back(); hist.back(); assert.equal(n, 0); assert.equal(loc.hash, '#/me');
  off(); hist.back(); assert.equal(loc.hash, '#/');
});
