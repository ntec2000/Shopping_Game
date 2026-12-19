import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanAnniv, dayCount, dueMoments, nextMoment, putAnniv, readCard, WISH, wishesOf, type Anniv } from '../src/talk/app/anniv.ts';
const now = new Date(2026, 11, 20, 4, 40).getTime(), a = (kind: string, y: number, m: number, d: number) => ({ id: 'x', title: 't', kind, y, m, d }) as Anniv;
const next = (v: Anniv) => { const n = nextMoment(v, now); return [n.left, n.label]; };
test('날수와 다음 기념일', () => {
  assert.equal(dayCount(a('couple', 2026, 12, 20), now), 1); assert.equal(dayCount(a('couple', 2026, 9, 12), now), 100);
  assert.deepEqual(next(a('couple', 2026, 9, 12)), [0, '100일']); assert.deepEqual(next(a('baby', 2026, 9, 13)), [1, '백일']); assert.deepEqual(next(a('baby', 2025, 12, 20)), [0, '첫돌']);
  assert.deepEqual(next(a('wedding', 2001, 12, 25)), [5, '25주년 · 은혼식']); assert.deepEqual(next(a('birthday', 1990, 12, 19)), [364, '생일']); assert.deepEqual(next(a('memorial', 2020, 12, 21)), [1, '6주기']);
  assert.deepEqual(next(a('etc', 2027, 1, 1)), [12, '그날']); assert.deepEqual(next(a('birthday', 2000, 2, 29)), [70, '생일'], '평년에는 2월 28일');
});
test('당일, 하루 전, 일주일 전에 알린다', () => { assert.deepEqual(dueMoments([a('etc', 2020, 12, 20), a('etc', 2020, 12, 21), a('etc', 2020, 12, 22), a('etc', 2020, 12, 27)], now).map((x) => x.left), [0, 1, 7]); });
test('없는 날짜와 빈 이름은 받지 않는다', () => { assert.equal(cleanAnniv(a('etc', 2026, 2, 30)), null); assert.throws(() => putAnniv([], { ...a('etc', 2026, 2, 3), title: ' ' })); assert.equal(cleanAnniv({ ...a('etc', 2026, 2, 3), kind: 'constructor' })!.kind, 'etc'); });
test('카드와 함께 쓴 한마디', () => {
  assert.equal(readCard({ id: 'card12', text: ' ' }), null); assert.equal(readCard({ id: 'card12', text: '축하해', design: '??' })!.design, 'balloon');
  const w = (sender: string, text: string, at: number, card = 'card12') => ({ type: WISH, sender, origin_server_ts: at, content: { [WISH]: { card, text } } });
  assert.deepEqual(wishesOf([w('@a', '하나', 1), w('@a', '둘', 3), w('@b', '축하', 2), w('@b', '다른 카드', 4, 'other1')], 'card12').map((x) => x.text), ['축하', '둘']);
});
