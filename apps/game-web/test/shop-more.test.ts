import { test } from 'node:test';
import assert from 'node:assert/strict';
import { doneKey, newDelivery, newReview, oddBook, readKeys, readMine, readReview, readShop, readShopGift, readTheirs, shipped, stateOfOrder, codeOf } from '../src/talk/app/shop.ts';
import { addParcel, readParcels, trackUrl, type Parcel } from '../src/talk/app/parcel.ts';
import { costOf, newTrip, readTrips, spanOf, type Trip } from '../src/talk/app/trip.ts';
import { adviceOf, repliesOf } from '../src/talk/app/advice.ts';
import { maxVouchers, sendWrong } from '../src/market/point-send.ts';

const T = new Date(2026, 11, 21, 12).getTime(), H = 3_600_000, D = 24 * H;
const shop = readShop({ cat: 'food', goods: [{ name: '반찬', price: 6000 }, { name: '찌개', price: 5500 }], dlv: { min: 10_000, tip: 3000 } })!;
const want = { shop: '!s:x', shopName: '가게', items: [{ name: '반찬', price: 6000, qty: 2 }, { name: '찌개', price: 5500, qty: 0 }], addr: '서울 금천구 독산동 1', note: '문 앞에' };

test('배달 주문: 합계, 최소 금액, 주소, 수량', () => {
  const b = newDelivery(want, shop, T); assert.equal(b.price, 15_000); assert.equal(b.dlv!.items.length, 1); assert.deepEqual(readMine(JSON.parse(JSON.stringify(b))), b);
  for (const x of [{ items: [] }, { items: [{ name: '반찬', price: 6000, qty: 1 }] }, { items: [{ name: '반찬', price: 6000, qty: 21 }] }, { items: [{ name: '반찬', price: 6000, qty: NaN }] }, { addr: ' ' }]) assert.throws(() => newDelivery({ ...want, ...x }, shop, T), JSON.stringify(x));
  assert.throws(() => newDelivery(want, { ...shop, dlv: null }, T)); assert.throws(() => newDelivery(want, { ...shop, closed: true }, T)); assert.equal(readShop({ cat: 'food', dlv: { min: -1, tip: 0 } })!.dlv, null);
  assert.equal(readMine({ ...b, dlv: undefined }), null); assert.equal(readMine({ ...b, way: 'pickup', qty: 30 }), null);
});
test('배달 주문: 값을 바꿔 보내면 사장님에게 알리고, 진행은 양쪽 값이 같을 때만', () => {
  const b = newDelivery(want, shop, T), d = b.dlv!; assert.equal(oddBook(shop, b, 0), false);
  for (const x of [{ price: 10 }, { dlv: { ...d, tip: 0 } }, { dlv: { ...d, items: [{ name: '반찬', price: 1, qty: 2 }] } }, { dlv: { ...d, items: [{ name: '없음', price: 6000, qty: 2 }] } }, { price: 9000, dlv: { ...d, items: [{ name: '반찬', price: 6000, qty: 1 }] } }]) assert.equal(oddBook(shop, { ...b, ...x }, 0), true, JSON.stringify(x));
  assert.equal(oddBook({ ...shop, dlv: null }, b, 0), true);
  const out = readTheirs({ order: 'out', price: b.price, start: b.start, courier: 'cj', no: '1234567890' })!; assert.equal(stateOfOrder(b, out, T), 'out'); assert.equal(stateOfOrder({ ...b, price: 1 }, out, T), 'wait');
  assert.deepEqual(readTheirs({ order: 'out', price: 1, start: 1, courier: 'evil', no: '12345678' }), { order: 'out', price: 1, start: 1 });
  assert.deepEqual(shipped('', ''), {}); assert.deepEqual(shipped('cj', '1234-5678-90'), { courier: 'cj', no: '1234567890' }); assert.throws(() => shipped('cj', 'abc')); assert.throws(() => shipped('toString', '12345678'));
});
test('후기: 끝난 주문과 쓴 사람이 모두 맞아야 한다', async () => {
  const k = await doneKey('id1', '@a:x'); assert.match(k, /^[0-9a-f]{24}$/); assert.notEqual(k, await doneKey('id1', '@b:x')); assert.notEqual(k, await doneKey('id2', '@a:x'));
  assert.deepEqual(readKeys({ keys: [k, 'x', 3] }), [k]); assert.deepEqual(readKeys(null), []); assert.throws(() => newReview(0, '')); assert.throws(() => newReview(6, '')); assert.deepEqual(readReview({ stars: 5, text: '', photos: ['mxc://a.b/c1', 'https://x/y', 3, 'mxc://a.b/c2', 'mxc://a.b/c3', 'mxc://a.b/c4'] })?.photos, ['mxc://a.b/c1', 'mxc://a.b/c2', 'mxc://a.b/c3']); assert.equal(readReview({ stars: 9 }), null); assert.deepEqual(readReview({ stars: 5, text: 3 }), { stars: 5, text: '' });
});
test('가게 선물 카드는 모양이 맞을 때만', () => {
  const g = { code: codeOf('i', '@a:x'), title: '케이크', shop: '!s:x', shopName: '가게', start: T, memo: '', qty: 2, send: false }; assert.deepEqual(readShopGift(g), g);
  for (const x of [{ code: 'x' }, { shop: 'javascript:1' }, { title: '' }, { start: 'x' }]) assert.equal(readShopGift({ ...g, ...x }), null, JSON.stringify(x));
});
test('송장: 번호 확인, 중복, 가득 찼을 때 받은 것부터 지우기', () => {
  const a = addParcel([], { id: '1', courier: 'cj', no: '6432-1180-9057', name: '청소기' }, T); assert.equal(a[0]!.no, '643211809057'); assert.ok(trackUrl('cj', a[0]!.no).startsWith('https://') && trackUrl('cj', a[0]!.no).endsWith('643211809057'));
  assert.throws(() => addParcel(a, { id: '2', courier: 'cj', no: '643211809057', name: '' }, T), /이미/); for (const no of ['123', 'abc12345678', '123456789012345']) assert.throws(() => addParcel([], { id: '2', courier: 'cj', no, name: '' }, T)); assert.throws(() => addParcel([], { id: '2', courier: 'constructor', no: '12345678', name: '' }, T));
  const full: Parcel[] = Array.from({ length: 100 }, (_, i) => ({ id: `${i}`, courier: 'cj', no: String(10_000_000 + i), name: '', at: i, got: i === 50, back: '' })); const b = addParcel(full, { id: 'n', courier: 'cj', no: '99999999', name: '' }, T);
  assert.equal(b.length, 100); assert.ok(!b.some((p) => p.id === '50')); assert.throws(() => addParcel(full.map((p) => ({ ...p, got: false })), { id: 'n', courier: 'cj', no: '99999999', name: '' }, T));
  assert.deepEqual(readParcels({ items: [null, { id: 'x', courier: 'cj', no: 'javascript:1', at: 1 }] }), []); assert.deepEqual(readParcels(null), []);
});
test('여행: 날 수와 예상 금액', () => {
  const t: Trip = { id: '1', kind: 'car', place: '강릉', name: '', start: T + D, end: T + 2 * D, people: 2, price: 65_000, memo: '' };
  assert.equal(spanOf(newTrip(t, T)), 2); assert.equal(costOf(t), 130_000); assert.equal(costOf({ ...t, kind: 'stay' }), 65_000); assert.equal(costOf({ ...t, kind: 'food', price: 12_000 }), 24_000);
  for (const x of [{ place: ' ' }, { start: T - 1 }, { end: T }, { end: T + 40 * D }, { people: 0 }, { price: NaN }, { kind: 'stay' as const, end: T + D + H }]) assert.throws(() => newTrip({ ...t, ...x }, T), JSON.stringify(x));
  assert.deepEqual(readTrips({ items: [t, { ...t, kind: 'x' }, null] }), [t]);
});
test('답장 조언: 가장 최근 이야기를 고른다', () => {
  assert.equal(adviceOf(['강릉 여행 갈래?', '생일 축하해']).kind, 'birthday'); assert.equal(adviceOf(['생일 축하해', '숙소는 어디로 할까']).kind, 'trip'); assert.equal(adviceOf(['점심 먹을래?']).kind, 'meal'); assert.equal(adviceOf([]).kind, 'none'); assert.equal(adviceOf(['여행', 'ㅇ', 'ㅇ', 'ㅇ', 'ㅇ', 'ㅇ', 'ㅇ']).kind, 'none');
  for (const l of ['여행', '생일', '견적', '고마워', '점심', '']) for (const [to] of adviceOf([l]).links) assert.ok(['#/travel', '#/anniv'].includes(to), `${l}: 가게로 잇지 않는다 (${to})`);
  assert.deepEqual(repliesOf('1. 좋아!\n- "나도 갈래"\n\n좋아!\n세 번째\n네 번째'), ['좋아!', '나도 갈래', '세 번째']);
});
test('까까바 앱으로 보낼 포인트', () => {
  const x = { exchangeable: 5000, dayLeft: 3000, rate: 1000 }; assert.equal(sendWrong(3, x), ''); assert.equal(maxVouchers(x), 3); assert.equal(maxVouchers({ ...x, exchangeable: 999 }), 0); for (const n of [0, 4, 6, 101, -1, 1.5, NaN, 1e20]) assert.notEqual(sendWrong(n, x), '', String(n));
});

test('룰렛·선물 상자·상품 맞추기는 결과와 상관없이 같은 포인트이고, 원 금액 할인권으로 바꿀 수 없다', async () => {
  const { DEV_POLICY } = await import('../src/config.ts');
  for (const k of ['roulette', 'gift', 'fortune', 'spin'] as const) assert.equal(typeof DEV_POLICY.fun[k], 'number');
  assert.deepEqual(DEV_POLICY.exchange.filter((x) => x.faceValueWon > 0), []);
});
