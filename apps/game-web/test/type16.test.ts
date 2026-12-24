import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ASKS, AXES, axisOf, FN, nextAsk, readResult, resultOf, sameLetters, shuffled, stackOf, T16S, typeOf, type Pick, type Said, type T16 } from '../src/talk/app/type16.ts';

const take = (say: (i: number, n: number) => Pick) => { const order = shuffled(() => .37), said: [number, Pick][] = []; for (let i = nextAsk(said, order); i >= 0; i = nextAsk(said, order)) { said.push([i, say(i, said.length)]); assert.ok(said.length <= ASKS.length); } return said; };
test('열여섯 유형: 뚜렷하게 답하면 그 유형이 나오고 12문항으로 끝난다', () => {
  for (const t of T16S) { const said = take((i) => { const q = ASKS[i]!; return AXES[q.ax][0] === t[q.ax] ? -2 : 2; }), r = resultOf(said, 1); assert.equal(r.t, t); assert.equal(said.length, 12, t); assert.ok(existsSync(new URL(`../public/type16/${t.toLowerCase()}.svg`, import.meta.url))); assert.ok(FN.filter((f) => r.fn![f] > r.fn![stackOf(t)[0]!]).length < 2); }
});
test('헷갈리는 축만 더 묻고, 같은 질문은 두 번 묻지 않는다', () => {
  let flip = 1; const said = take((i) => ASKS[i]!.ax === 2 ? ((flip = -flip) as Pick) : 2), n = AXES.map((_, a) => axisOf(said, a).n);
  assert.deepEqual(n, [3, 3, 6, 3]); assert.equal(new Set(said.map((x) => x[0])).size, said.length);
  assert.equal(nextAsk([], shuffled()) >= 0, true); assert.equal(axisOf([], 0).p.toFixed(3), '0.500');
});
test('인지기능 차례', () => {
  const want: Partial<Record<T16, string>> = { INTJ: 'Ni Te Fi Se', ENFP: 'Ne Fi Te Si', ISFJ: 'Si Fe Ti Ne', ESTP: 'Se Ti Fe Ni', INFP: 'Fi Ne Si Te', ENTJ: 'Te Ni Se Fi' };
  for (const [t, s] of Object.entries(want)) assert.equal(stackOf(t as T16).slice(0, 4).join(' '), s); for (const t of T16S) assert.equal(new Set(stackOf(t)).size, 8);
});
test('저장·공개 값 확인', () => {
  const r = resultOf([[0, -2], [6, 1]] as Said, 5); assert.deepEqual(readResult(JSON.parse(JSON.stringify(r))), r);
  assert.equal(readResult({ t: 'ABCD', at: 1 }), null); assert.deepEqual(readResult({ t: 'INFP', at: 1, ax: [1, 200, 3, 4] }), { t: 'INFP', at: 1, ax: [], fn: null });
  assert.equal(typeOf({ t16: 'INFP' }), 'INFP'); assert.equal(typeOf({ t16: '<b>' }), ''); assert.equal(typeOf(null), ''); assert.equal(sameLetters('INFP', 'ENFJ'), 2);
});
