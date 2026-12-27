import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ASK_OPEN, matchShops, codeOf, compareQuotes, dayTime, liveDeals, newAsk, newBook, newDeal, newQuote, oddBook, offOf, orderTag, parseFaq, parseGoods, readMine, readShop, readTheirs, stateOfOrder, typedCode, type Book } from '../src/talk/app/shop.ts';

const T = Date.UTC(2026, 11, 21, 3), H = 3_600_000; // 한국 정오
const deal = { id: 'd1', title: '반찬 3팩', was: 10_000, off: 40, until: T + 2 * H, left: 20, goal: 0, way: 'pickup' as const };
const buy = { shop: '!s:x', shopName: '가게', title: '반찬 3팩', unit: 6000, qty: 2, start: T + H, way: 'pickup' as const, deal: 'd1', group: '' };

test('특가: 할인 가격, 마감, 잘못된 값', () => {
  const d = newDeal(deal, T); assert.equal(d.now, 6000); assert.equal(offOf(d), 40);
  for (const bad of [{ title: ' ' }, { was: 50 }, { off: 0 }, { off: 95 }, { off: 1.5 }, { until: T + 60_000 }, { until: T + 15 * 24 * H }, { goal: 1 }, { left: -1 }, { was: NaN }, { until: NaN }]) assert.throws(() => newDeal({ ...deal, ...bad }, T), JSON.stringify(bad));
  const s = readShop({ cat: 'food', area: '독산동', deals: [d, { ...d, id: 'old', until: T - 1 }, { ...d, now: 20_000 }, { ...d, id: '__proto__' }, null] })!;
  assert.deepEqual(liveDeals(s, T).map((x) => x.id), ['d1']); assert.deepEqual(liveDeals({ ...s, closed: true }, T), []);
});
test('받은 가게 정보는 모양이 맞는 것만 남긴다', () => {
  for (const bad of [null, 1, [], {}, { cat: 'toString' }, { cat: 5 }]) assert.equal(readShop(bad), null);
  const s = readShop({ cat: 'food', area: 3, goods: [{ name: '밥', price: 8000 }, { name: '', price: 1 }, { name: '국', price: '1' }, 7], faq: 'x', quote: 'yes' })!;
  assert.deepEqual(s.goods.map((g) => [g.name, g.price, g.was, g.left, g.st, g.kind]), [['밥', 8000, 0, -1, 'on', 'delivery']]); assert.deepEqual(s.faq, []); assert.equal(s.quote, false); assert.equal(s.area, '');
});
test('메뉴와 자주 묻는 질문 적기', () => {
  assert.deepEqual(parseGoods('비빔밥 8,000원\n\n한우 국밥 세트 12000'), [{ name: '비빔밥', price: 8000 }, { name: '한우 국밥 세트', price: 12_000 }]);
  assert.throws(() => parseGoods('비빔밥')); assert.deepEqual(parseFaq('주차 되나요? = 두 대 = 가능'), [{ q: '주차 되나요?', a: '두 대 = 가능' }]); assert.throws(() => parseFaq('주차'));
});
test('예약은 가격과 시각이 양쪽에서 같을 때만 확정', () => {
  const b = newBook(buy, T, deal.until); assert.equal(b.price, 12_000);
  const ok = { order: 'yes' as const, price: 12_000, start: T + H };
  assert.equal(stateOfOrder(b, null, T), 'wait'); assert.equal(stateOfOrder(b, ok, T), 'yes'); assert.equal(stateOfOrder(b, { ...ok, order: 'done' }, T), 'done'); assert.equal(stateOfOrder(b, { ...ok, order: 'no' }, T), 'no');
  assert.equal(stateOfOrder({ ...b, price: 100 }, ok, T), 'wait'); assert.equal(stateOfOrder({ ...b, start: T + 2 * H }, ok, T), 'wait'); assert.equal(stateOfOrder({ ...b, price: 100 }, { ...ok, order: 'done' }, T), 'wait');
  assert.equal(stateOfOrder(null, ok, T), 'gone'); assert.equal(stateOfOrder(b, null, T + 30 * H), 'past');
  for (const bad of [{ qty: 0 }, { qty: 21 }, { start: T - H }, { start: deal.until + 1 }, { start: NaN }]) assert.throws(() => newBook({ ...buy, ...bad }, T, deal.until), JSON.stringify(bad));
  assert.throws(() => newBook(buy, deal.until, deal.until), /마감/); assert.deepEqual(readMine(JSON.parse(JSON.stringify(b))), b);
});
test('견적: 손님이 그대로 고르면 확정, 값을 바꾸면 확정되지 않는다', () => {
  const a = newAsk({ shop: '!s:x', shopName: '가게', group: 'g', title: '에어컨 청소', body: '010-1234-5678로 연락', area: '독산동', photo: '', start: 0 }, T);
  assert.ok(!a.body.includes('1234-5678')); assert.equal(stateOfOrder(a, null, T), 'asked');
  const q = newQuote({ price: 80_000, start: T + 24 * H, lines: '분해 청소', as: '3개월', fee: '무료' }, T); assert.equal(stateOfOrder(a, readTheirs(q), T), 'quoted');
  const { body: _, area: __, photo: ___, ...base } = a, b: Book = { ...base, order: 'book', price: q.price, qty: 1, start: q.start, way: 'visit', deal: '', kind: 'meetup', remind: [60, 10] };
  assert.equal(stateOfOrder(b, q, T), 'yes'); assert.equal(stateOfOrder({ ...b, price: 1 }, q, T), 'wait');
  assert.throws(() => newQuote({ ...q, price: -1 }, T)); assert.throws(() => newQuote({ ...q, start: T - 1 }, T)); assert.equal(readTheirs({ order: 'quote', price: '1', start: T }), null);
  assert.deepEqual(compareQuotes([{ q, n: 1 }, { q: { ...q, price: 70_000 }, n: 2 }, { q: { ...q, start: T + H }, n: 3 }]).map((x) => x.n), [2, 3, 1]);
});
test('가게에 올린 값이나 조건과 다른 예약은 사장님에게 알린다', () => {
  const s = readShop({ cat: 'food', goods: [{ name: '밥', price: 8000 }], deals: [newDeal(deal, T), newDeal({ ...deal, id: 'g', goal: 3 }, T)] })!, b = newBook(buy, T);
  assert.equal(oddBook(s, b, 0), false); assert.equal(oddBook(s, newBook({ ...buy, deal: '', title: '밥', unit: 8000 }, T), 0), false);
  for (const x of [{ price: 10 }, { deal: 'none' }, { group: 'x' }, { title: '한우' }, { deal: '', title: '없는 것' }]) assert.equal(oddBook(s, { ...b, ...x }, 0), true, JSON.stringify(x));
  assert.equal(oddBook(null, b, 0), true); assert.equal(oddBook(s, { ...b, deal: 'g' }, 2), true); assert.equal(oddBook(s, { ...b, deal: 'g' }, 3), false);
});
test('예약 번호: 손님과 예약마다 다르고, 적은 모양이 달라도 찾는다', () => {
  const c = codeOf('id1', '@a:x'); assert.match(c, /^[2-9A-HJ-NP-Z]{8}$/); assert.equal(typedCode(`kkb${c.toLowerCase()}`), c); assert.equal(typedCode(`${c.slice(0, 4)}-${c.slice(4)}`), c);
  assert.equal(typedCode('KKBA2345'), 'KKBA2345'); assert.equal(new Set(Array.from({ length: 3000 }, (_, i) => codeOf(`m${T}.${i}`, '@a:x'))).size, 3000); assert.notEqual(codeOf('id1', '@b:x'), c);
});
test('광고 알림은 한국 시각 8시부터 21시까지', () => {
  const at = (h: number) => Date.UTC(2026, 11, 21, h) - 9 * H; assert.equal(dayTime(at(8)), true); assert.equal(dayTime(at(20)), true); assert.equal(dayTime(at(21)), false); assert.equal(dayTime(at(7)), false); assert.equal(dayTime(at(0)), false);
});
test('목록에 보이는 처리 상태: 손님과 가게가 다른 말로 보고, 끝난 것은 보이지 않는다', () => {
  const ask = newAsk({ shop: '!s:x', shopName: '가게', group: '', title: '에어컨 청소', body: '', area: '', photo: '', start: 0 }, T), book = newBook(buy, T), at = (mine: typeof ask | Book, state: Parameters<typeof orderTag>[0]['state'], me = 'a') => orderTag({ mine, state, who: 'a' }, me);
  assert.deepEqual([at(ask, 'asked'), at(ask, 'asked', 'b'), at({ ...ask, q: true }, 'asked', 'b')], ['견적 기다림', '견적 요청 옴', '문의 옴']);
  assert.deepEqual([at(ask, 'quoted'), at(book, 'yes'), at(book, 'wait', 'b')], ['견적 도착', '예약 확정', '새 예약']);
  for (const end of ['done', 'gone', 'past', 'no'] as const) assert.equal(at(book, end), '');
});

test('견적 요청: 48시간 뒤 저절로 마감하고, 받은 견적은 남는다', () => {
  const a = readMine(newAsk({ shop: '!s:x', shopName: '가게', group: 'g', title: '이사', body: '', area: '', photo: '', start: 0 }, T))!;
  assert.equal(stateOfOrder(a, null, T + ASK_OPEN), 'asked'); assert.equal(stateOfOrder(a, null, T + ASK_OPEN + 1), 'past');
  const q = newQuote({ price: 1000, start: T + 5 * 24 * H, lines: '이사', as: '', fee: '' }, T); assert.equal(stateOfOrder(a, readTheirs(q), T + 3 * ASK_OPEN), 'quoted');
  const { until: _, ...old } = a as typeof a & { until: number }; assert.equal(stateOfOrder(readMine(old), null, T + 30 * 24 * H), 'asked'); // 예전에 보낸 요청
});
test('견적: 동네가 맞는 가게부터, 순서 고르기', () => {
  const v = (id: string, area: string, cat = 'move', room?: object) => ({ id, room, shop: { cat: cat as 'move', area } });
  assert.deepEqual(matchShops([v('a', '강남'), v('b', '강남', 'move', {}), v('c', '독산동, 시흥동'), v('d', '시흥동', 'food')], 'move', '금천구 시흥동').map((x) => [x.v.id, x.near]), [['c', true], ['b', false], ['a', false]]);
  assert.ok(matchShops([v('a', '강남')], 'move', '').every((x) => !x.near));
  const q = (price: number, start: number, stars: number) => ({ q: { ...newQuote({ price, start: T + start * H, lines: 'x', as: '', fee: '' }, T) }, stars }), l = [q(300, 1, 0), q(100, 9, 3), q(200, 5, 5)];
  assert.deepEqual((['price', 'date', 'stars'] as const).map((k) => compareQuotes(l, k)[0]!.q.price), [100, 300, 200]);
});
