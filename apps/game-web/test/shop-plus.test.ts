import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autoQuote, rangeFor, faqHit, newPro, newSteps, newStop, nextStep, rateFor, stopNow, unitAt } from '../src/talk/app/shop-plus.ts';
import { bookDays, daysTo, dueOf, newAsk, newDeal, newStay, oddBook, putGoods, readShop, type Goods } from '../src/talk/app/shop.ts';
import { answerOf, ANSWER } from '../src/pages/post-count.ts';

const H = 3_600_000, T = Date.UTC(2026, 11, 21, 3), base = { cat: 'food', area: '독산동', goods: [], faq: [], deals: [], quote: true };
test('자동 답: 물음에 질문의 낱말이 있을 때만', () => {
  const faq = [{ q: '주차 되나요', a: '두 대' }, { q: '영업 시간은 몇 시까지인가요', a: '9시' }];
  assert.equal(faqHit(faq, '혹시 주차 가능한가요?')?.a, '두 대'); assert.equal(faqHit(faq, '영업시간이 몇 시까지예요?')?.a, '9시');
  for (const x of ['주차했어요', '안녕하세요', '얼마예요?', '?', `주차 ${'가'.repeat(200)}?`]) assert.equal(faqHit(faq, x), null, x);
});
test('푸드트럭이 서는 곳: 시간이 맞아야 하고 끝나면 보이지 않는다', () => {
  const s = newStop('독산역 1번 출구', T, T + 4 * H, T); assert.equal(stopNow({ stop: s }, T + 1)?.place, '독산역 1번 출구'); assert.equal(stopNow({ stop: s }, T + 4 * H), null); assert.equal(stopNow({ stop: s, closed: true }, T), null);
  for (const [a, b] of [[T, T], [T, T + 17 * H], [T + 8 * 24 * H, T + 8 * 24 * H + H], [NaN, T + H]]) assert.throws(() => newStop('역', a!, b!, T)); assert.throws(() => newStop(' ', T, T + H, T));
});
test('공동구매 단계 할인: 모인 만큼 싸지고, 거꾸로 된 단계는 받지 않는다', () => {
  const d = newSteps(newDeal({ id: 'g', title: '청소', was: 80_000, off: 20, goal: 5, left: 0, until: T + 24 * H, way: 'visit' }, T), [{ goal: 10, off: 36 }, { goal: 20, off: 50 }]);
  assert.deepEqual([0, 5, 9, 10, 25].map((n) => unitAt(d, n)), [64_000, 64_000, 64_000, 51_200, 40_000]); assert.equal(nextStep(d, 9)?.goal, 10); assert.equal(nextStep(d, 20), null);
  for (const l of [[{ goal: 5, off: 30 }], [{ goal: 9, off: 20 }], [{ goal: 9, off: 40 }, { goal: 12, off: 30 }], [{ goal: NaN, off: 40 }]]) assert.throws(() => newSteps(d, l));
  assert.equal(readShop({ ...base, deals: [d] })!.deals[0]!.steps?.length, 2);
});
test('단가표와 자동 견적: 켠 가게가 날짜 있는 요청에만', () => {
  const rates = [{ name: '에어컨 청소', price: 50_000 }, { name: '벽걸이 에어컨 청소', price: 60_000 }], s = readShop({ ...base, rates, autoq: true })!, ask = (start: number, title = '벽걸이 에어컨청소 1대') => newAsk({ shop: '!s:x', shopName: '가게', group: '', title, body: '', area: '', photo: '', start }, T);
  assert.equal(rateFor(rates, '벽걸이에어컨 청소요')?.price, 60_000); assert.equal(rateFor(rates, '이사'), null);
  assert.equal(autoQuote(s, ask(T + 48 * H), T)?.price, 60_000); assert.equal(autoQuote(s, ask(0), T), null); assert.equal(autoQuote(s, ask(T + 48 * H, '이사'), T), null); assert.equal(autoQuote({ ...s, autoq: undefined } as never, ask(T + 48 * H), T), null);
});
test('전문가 소개: 사진 수와 경력', () => { assert.equal(newPro(7, ['mxc://a/b'], []).years, 7); assert.throws(() => newPro(NaN, [], [])); assert.throws(() => newPro(1, Array(9).fill('mxc://a/b'), [])); });
const goods = (x: Partial<Goods> & { full?: number }) => putGoods([], { name: '차', kind: 'car', biz: 'K03.0.0', desc: '', full: 50_000, off: 0, left: -1, st: 'on', gift: '', say: '', ...x } as never)[0]!;
test('렌터카 보험: 값을 하루씩 더하고, 화면이 보낸 값은 가게가 다시 셈한다', () => {
  const car = goods({ ins: [{ name: '완전자차', price: 15_000 }] }), who = { shop: '!s:x', shopName: '가게', start: T + 24 * H, end: T + 72 * H, people: 2 }, b = newStay({ ...who, ins: '완전자차' }, car, T), s = readShop({ ...base, goods: [car] });
  assert.equal(b.price, 195_000); assert.equal(newStay(who, car, T).price, 150_000); assert.throws(() => newStay({ ...who, ins: '없는 것' }, car, T));
  assert.equal(oddBook(s, b, 0), false); assert.equal(oddBook(s, { ...b, price: 150_000 }, 0), true); assert.equal(oddBook(s, { ...b, stay: { ...b.stay!, ins: '가짜' } }, 0), true);
});
test('부동산 매물: 꼭 적을 것이 있고, 보러 가는 약속은 0원', () => {
  const house = { deal: 'rent', rent: 550_000, fee: 60_000, size: 3300, rooms: 1, floor: '3층', place: '독산동', move: '바로', reg: '제1-23호' } as const, g = goods({ kind: 'booking', full: 10_000_000, house }), s = readShop({ ...base, cat: 'home', goods: [g] })!;
  assert.equal(s.goods[0]!.house?.rent, 550_000); assert.equal(dueOf(g), 0); assert.equal(readShop({ ...base, goods: [g] })!.goods[0]!.house, undefined); assert.throws(() => goods({ kind: 'booking', house: { ...house, reg: '' } }));
});
test('답 고르기: 질문한 사람이 마지막에 고른 것만', () => {
  const e = (sender: string, pick: string, ts: number) => ({ type: ANSWER, event_id: `${ts}`, sender, origin_server_ts: ts, content: { [ANSWER]: { post: 'p', pick } } }) as never;
  assert.equal(answerOf([e('a', 'x', 1), e('b', 'y', 3), e('a', 'z', 2)], 'p', 'a'), 'z'); assert.equal(answerOf([e('a', 'x', 1), e('a', '', 2)], 'p', 'a'), ''); assert.equal(answerOf([e('b', 'x', 1)], 'p', 'a'), '');
});

test('여러 가게 단가표로 본 예상 금액은 3곳부터', () => {
  const a = [{ name: '에어컨 청소', price: 50_000 }], b = [{ name: '에어컨 청소', price: 70_000 }], c = [{ name: '에어컨 청소', price: 60_000 }], d = [{ name: '이사', price: 1 }];
  assert.equal(rangeFor([a, b, d], '에어컨 청소 부탁'), null);
  assert.deepEqual(rangeFor([a, b, c, d, undefined], '에어컨 청소 부탁'), { n: 3, lo: 50_000, mid: 60_000, hi: 70_000 });
});
test('예약 달력: 묵는 날은 나가는 날까지 잇고, 맛집과 보통 예약은 하루', () => {
  const at = (d: number, hh: number) => new Date(2026, 11, d, hh).getTime(), n = (kind: 'car' | 'stay' | 'food', a: number, b: number) => bookDays({ start: a, stay: { kind, end: b, people: 2 } }).map((x) => x.getDate());
  assert.deepEqual(n('stay', at(30, 15), new Date(2027, 0, 2, 11).getTime()), [30, 31, 1, 2]); assert.deepEqual(n('car', at(28, 10), at(29, 10)), [28, 29]); assert.deepEqual(n('food', at(28, 18), at(28, 18)), [28]);
  assert.equal(bookDays({ start: at(28, 9) }).length, 1); assert.equal(bookDays({ start: at(1, 9), stay: { kind: 'car', end: at(1, 9) + 999 * 24 * H, people: 1 } }).length, 32);
  assert.equal(daysTo(at(28, 0), at(27, 23)), 1); assert.equal(daysTo(at(28, 23), at(28, 1)), 0); assert.equal(daysTo(at(27, 23), at(28, 1)), -1);
});
