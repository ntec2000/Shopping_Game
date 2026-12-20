import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveStock, newBook, newDelivery, newGift, newInquiry, newQuote, newStay, newTake, newTold, oddBook, oddTake, openNow, putGoods, readMine, readShop, readShopGift, readTheirs, sellable, shopOnly, stateOfOrder, type Goods } from '../src/talk/app/shop.ts';
import { addBack, addSale, channelOf, guests, lowStock, markPaid, monthOf, needs, netOf, paid, readCenter, readMonth, searchGoods, sum, tabOf, week, type Month } from '../src/talk/app/shop-center.ts';
import { BIZ } from '../src/talk/app/biz.ts';

const T = Date.UTC(2026, 11, 21, 3), H = 3_600_000, D = 24 * H, back = <X>(x: X) => JSON.parse(JSON.stringify(x)) as unknown; // 한국 월요일 정오
const base = { name: '반찬', kind: 'delivery' as const, biz: 'K03.0.0', desc: '', full: 10_000, off: 8000, left: 5, st: 'on' as const, gift: '' as const, say: '' };
const g = (x: Partial<Goods>): Goods => ({ ...putGoods([], base)[0]!, ...x }), who = { shop: '!s:x', shopName: '가게' };
const shop = readShop({ cat: 'food', goods: [g({}), g({ name: '김', kind: 'parcel', gift: 'parcel' }), g({ name: '방', kind: 'stay', price: 100_000, was: 0, left: -1 }), g({ name: '차', kind: 'car', price: 65_000, was: 0 }), g({ name: '상', kind: 'food', price: 12_000, was: 0 }), g({ name: '떡', st: 'hidden' }), g({ name: '묵', left: 0 })], dlv: { min: 0, tip: 3000 } })!, of = (n: string) => shop.goods.find((x) => x.name === n)!;

test('상품: 할인, 이름 겹침, 잘못된 값, 고치기', () => {
  const l = putGoods([], base); assert.deepEqual([l[0]!.price, l[0]!.was], [8000, 10_000]); assert.deepEqual(readShop({ cat: 'food', goods: back(l) })!.goods, l);
  for (const x of [{ name: ' ' }, { biz: 'K03.0' }, { biz: '' }, { full: 0 }, { full: NaN }, { off: 10_000 }, { off: -1 }, { left: -2 }, { left: NaN }, { left: 1.5 }, { gift: 'parcel' as const, kind: 'service' as const }]) assert.throws(() => putGoods([], { ...base, ...x }), JSON.stringify(x));
  assert.throws(() => putGoods(l, base), /같은 이름/); const e = putGoods(l, { ...base, name: '새 반찬', off: 0 }, '반찬'); assert.equal(e.length, 1); assert.deepEqual([e[0]!.name, e[0]!.price, e[0]!.was], ['새 반찬', 10_000, 0]);
});
test('주류·약국·상품권은 배송과 선물을 막는다', () => {
  for (const b of ['K03.4', 'K03.4.0', 'K14.2.1', 'K14.5.1', 'K23.7.0', 'K03.6.10']) assert.ok(shopOnly(b), b); for (const b of ['K03.6.1', 'K14.20.1', 'K03.0.4', 'K03.40.1']) assert.ok(!shopOnly(b), b);
  assert.throws(() => putGoods([], { ...base, biz: 'K03.4.0' }), /배송/); assert.throws(() => putGoods([], { ...base, kind: 'booking', biz: 'K23.7.0', gift: 'voucher' })); assert.equal(putGoods([], { ...base, kind: 'booking', biz: 'K03.4.0' }).length, 1);
  const s = readShop({ cat: 'food', goods: [{ ...base, price: 1, biz: 'K03.4.0', kind: 'parcel', gift: 'parcel' }] })!.goods[0]!; assert.equal(s.kind, 'booking'); assert.equal(s.gift, '');
  assert.match(BIZ.K03![1][4]![0], /주류/); assert.match(BIZ.K03![1][6]![1][10]!, /담배/); assert.match(BIZ.K14![1][2]![0], /약국/); assert.match(BIZ.K14![1][5]![0], /동물약국/); assert.match(BIZ.K23![1][7]![0], /상품권/); // 번호가 밀리면 막는 분류도 밀린다
});
test('영업 시간: 한국 시각, 쉬는 날, 밤 12시를 넘기는 가게', () => {
  const t = { open: '09:00', shut: '20:00', off: [0] }; assert.equal(openNow(t, T), 'open'); assert.equal(openNow(t, T + 8 * H), 'shut'); assert.equal(openNow(t, T - D), 'off'); assert.equal(openNow(null, T), null);
  const n = { open: '18:00', shut: '02:00', off: [1] }; assert.equal(openNow(n, T + 8 * H), 'off'); assert.equal(openNow(n, T + 13 * H), 'off'); assert.equal(openNow(n, T - 11 * H), 'open'); assert.equal(openNow({ ...n, off: [] }, T), 'shut');
  assert.equal(readShop({ cat: 'food', time: { open: '9시', shut: '20:00' } })!.time, null); assert.deepEqual(readShop({ cat: 'food', time: { open: '09:00', shut: '24:00' } })!.time, null); assert.deepEqual(readShop({ cat: 'food', time: { ...t, off: [0, 9, 'x'] } })!.time, t);
});
test('재고: 받으면 줄고 취소하면 돌아온다', () => {
  const b = newBook({ ...who, title: '반찬', unit: 8000, qty: 2, start: T + H, way: 'pickup', deal: '', group: '' }, T), l = moveStock(shop.goods, b, -1); assert.equal(l[0]!.left, 3); assert.equal(moveStock(l, b, 1)[0]!.left, 5);
  assert.throws(() => moveStock([g({ left: 1 })], b, -1), /재고/); assert.equal(moveStock([g({ left: -1 })], b, -1)[0]!.left, -1); assert.equal(moveStock(shop.goods, { ...b, deal: 'd' }, -1)[0]!.left, 5);
  const d = newDelivery({ ...who, items: [{ name: '반찬', price: 8000, qty: 5 }], addr: '서울 금천구 1', note: '' }, shop, T); const z = moveStock(shop.goods, d, -1)[0]!; assert.equal(z.left, 0); assert.equal(sellable(z), false);
  for (const i of [{ name: '떡', price: 8000, qty: 1 }, { name: '묵', price: 8000, qty: 1 }, { name: '반찬', price: 8000, qty: 6 }]) assert.throws(() => newDelivery({ ...who, items: [i], addr: '서울 금천구 1', note: '' }, shop, T), i.name);
});
test('렌터카는 날, 숙소는 밤, 맛집은 사람 수로 셈하고, 값을 바꾸면 사장님에게 알린다', () => {
  const x = { ...who, start: T + D, end: T + 3 * D, people: 4 }, car = newStay(x, of('차'), T), room = newStay(x, of('방'), T), meal = newStay(x, of('상'), T); assert.deepEqual([car.price, room.price, meal.price], [195_000, 200_000, 48_000]);
  for (const b of [car, room, meal]) { assert.deepEqual(readMine(back(b)), b); assert.equal(oddBook(shop, b, 0), false); assert.equal(oddBook(shop, { ...b, price: 1 }, 0), true); assert.equal(channelOf(b), 'trip'); }
  assert.equal(readMine({ ...car, qty: 1, price: 65_000 }), null); assert.equal(readMine({ ...car, stay: { kind: 'x' } }), null); assert.equal(oddBook(shop, { ...car, stay: undefined, qty: 1, price: 65_000 }, 0), true);
  for (const y of [{ start: T - 1 }, { end: T }, { end: T + 60 * D }, { people: 0 }, { people: 51 }, { end: NaN }]) assert.throws(() => newStay({ ...x, ...y }, of('차'), T), JSON.stringify(y)); assert.throws(() => newStay({ ...x, end: x.start + H }, of('방'), T)); assert.throws(() => newStay(x, of('반찬'), T));
});
test('택배 선물: 친구의 주소는 사장님이 받은 선물 주문과 맞을 때만', () => {
  const b = newGift({ ...who, qty: 2, say: '고마워' }, of('김'), shop, T); assert.equal(b.price, 19_000); assert.deepEqual(readMine(back(b)), b); assert.equal(oddBook(shop, b, 0), false); assert.equal(oddBook(shop, { ...b, price: 16_000 }, 0), true); assert.throws(() => newGift({ ...who, qty: 1, say: '' }, of('반찬'), shop, T));
  const card = readShopGift({ code: 'ABCD2345', title: '김', shop: '!s:x', shopName: '가게', start: T, memo: '', qty: 2, send: true })!, t = newTake(card, '서울 금천구 1', '', T); assert.deepEqual(readMine(back(t)), t); assert.equal(channelOf(t), 'gift');
  assert.equal(oddTake(t, b, 1), false); assert.equal(oddTake(t, b, 2), true); assert.equal(oddTake(t, null, 1), true); assert.equal(oddTake({ ...t, title: '소고기' }, b, 1), true); assert.equal(oddTake({ ...t, dlv: { ...t.dlv!, items: [{ name: '김', price: 0, qty: 20 }] } }, b, 1), true); assert.equal(oddBook(shop, t, 0), true); assert.throws(() => newTake(card, ' ', '', T));
});
test('문의와 먼저 보낸 견적서, 준비 단계, 반품 답', () => {
  const q = newInquiry({ ...who, title: '반찬', body: '주차 되나요? 010-1234-5678' }); assert.ok(!q.body.includes('1234-5678')); assert.deepEqual(readMine(back(q)), q); assert.equal(stateOfOrder(q, null, T), 'asked'); assert.equal(stateOfOrder(q, readTheirs(back(newTold('네 02-123-4567'))), T), 'told'); assert.throws(() => newTold(' '));
  const o = newQuote({ price: 5000, start: T + D, lines: '밑반찬', as: '', fee: '', until: T + 7 * D, offer: { ...who, title: '납품' } }, T); assert.deepEqual(readTheirs(back(o)), o); assert.equal((readTheirs({ ...o, offer: { shop: 3 } }) as typeof o).offer, undefined);
  const b = newDelivery({ ...who, items: [{ name: '김', price: 8000, qty: 1 }], addr: '서울 금천구 1', note: '' }, shop, T); assert.equal(channelOf(b), 'parcel'); const a = { order: 'cook' as const, price: b.price, start: b.start }; assert.equal(stateOfOrder(b, readTheirs(a), T), 'cook'); assert.equal(stateOfOrder({ ...b, price: 1 }, readTheirs(a), T), 'wait');
  const r = { ...b, back: { swap: true, why: 'size' as const, more: '' } }; assert.deepEqual(readMine(back(r)), r); assert.equal((readMine({ ...b, back: { why: 'constructor' } }) as typeof b).back, undefined);
  const row = (mine: typeof b, theirs: object | null, at = T) => { const t = readTheirs(theirs); return { id: '1', who: '@a:x', mine, theirs: t, state: stateOfOrder(mine, t, at) }; }; assert.equal(needs(row(r, { ...a, order: 'done' })), true); assert.equal(needs(row(r, { ...a, order: 'done', back: 'ok' })), false); assert.equal(needs(row(b, null)), true); assert.equal(needs(row(b, { ...a, order: 'out' })), false); assert.equal(tabOf(row(b, null)), 'parcel');
});
test('장부: 하루·방법마다 한 줄, 반품, 받은 돈, 단골 통계', () => {
  let m: Month = readMonth(null); for (const [w, won] of [['@a:x', 5000], ['@a:x', 3000], ['@b:x', 2000]] as const) m = addSale(m, { shop: 's', ch: 'delivery', won, who: w }, T); assert.equal(m.rows.length, 1); assert.deepEqual([m.rows[0]!.n, netOf(m.rows[0]!)], [3, 10_000]);
  m = markPaid(m, m.rows[0]!); assert.ok(paid(m.rows[0]!)); m = addSale(m, { shop: 's', ch: 'delivery', won: 1000, who: '@b:x' }, T); assert.ok(!paid(m.rows[0]!)); m = addBack(m, { shop: 's', ch: 'delivery', won: 4000 }, T); assert.equal(sum(m.rows), 7000); assert.ok(paid(m.rows[0]!)); m = addBack(m, { shop: 's', ch: 'parcel', won: 500 }, T); assert.equal(sum(m.rows), 6500);
  assert.deepEqual(readMonth(back(m)).rows, m.rows); assert.equal(readMonth({ rows: [{ shop: 's', day: 'x' }, null, { shop: 's', day: '2026-12-21', ch: 'toString', n: 1, won: 1, back: 0, got: 0 }], who: { s: { a: 'x' } } }).rows.length, 0);
  const w = week(m.rows, T); assert.equal(w.length, 7); assert.equal(w[6]!.day, '2026-12-21'); assert.equal(w[6]!.won, 6500); assert.equal(monthOf(Date.UTC(2026, 11, 31, 16)), '202701');
  const nov = addSale(readMonth(null), { shop: 's', ch: 'pickup', won: 1, who: '@c:x' }, T - 30 * D), dec = addSale(m, { shop: 's', ch: 'pickup', won: 1, who: '@c:x' }, T); assert.deepEqual(guests([{ month: '202611', m: nov }, { month: '202612', m: dec }], 's', T), { all: 3, rate: 100, again: 3 }); assert.deepEqual(guests([], 's', T), { all: 0, rate: 0, again: 0 });
});
test('상품 찾기, 재고 알림, 설정 읽기', () => {
  assert.deepEqual(lowStock(shop.goods).map((x) => x.name), ['묵']); assert.deepEqual(searchGoods(shop.goods, '신선', '', 'on', (b) => b === 'K03.0.0' ? '신선식품' : '').length, 6); assert.deepEqual(searchGoods(shop.goods, '', 'stay', '', () => '').map((x) => x.name), ['방']);
  assert.deepEqual(readCenter(null), { shop: '', order: true, ask: true, stock: true, share: [] }); assert.equal(readCenter({ order: false }).order, false);
});
