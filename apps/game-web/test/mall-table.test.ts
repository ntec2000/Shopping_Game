import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csv } from '../src/talk/app/own.ts';
import { cleanProduct, couponCut, bestCoupon, findProducts, withCoupons, type Coupon, type Product, type Query } from '../src/mall/product.ts';
import { decodeCsv, fillSales, fresh, itemRows, readCsv, readItems, readShips, shipRows } from '../src/mall/table.ts';
import { afterPartial } from '../src/mall/ship.ts';
import type { MallOrder } from '../src/mall/api.ts';

const make = (o: object = {}): Product => cleanProduct({ id: 'i1', shopId: 's1', name: '딸기잼, "수제"', category: '식품', price: 12000, sale: 9900, stock: 5, status: 'open', prep: 60, sold: 3, keywords: ['=잼', '딸기'], ...o });
const order = (o: object = {}): MallOrder => ({ id: 'o1', shopId: 's1', storeName: '가게', lines: [{ itemId: 'i1', key: '', name: '잼', unit: 9900, qty: 2, sum: 19800 }], total: 22800, off: 0, pickupAt: null, pickupCode: null, status: 'accepted', createdAt: '2026-12-21T00:00:00Z', memo: '', shipping: { zip: '08507', zone: 'basic', base: 3000, surcharge: 0, total: 3000 }, ...o });

test('표: 쉼표, 따옴표, 줄바꿈, 옛 한글 방식', () => {
  assert.deepEqual(readCsv('\ufeffa,"b, ""c""\nd"\r\n\r\n\'=1,2'), [['a', 'b, "c"\nd'], ['=1', '2']]);
  assert.equal(decodeCsv(new Uint8Array([0xb0, 0xa1]).buffer), '가'); assert.equal(decodeCsv(new TextEncoder().encode('가').buffer as ArrayBuffer), '가');
});
test('상품 표: 받은 그대로 올리면 바뀌는 것이 없다', () => {
  const p = make(), { ok, bad } = readItems(csv(itemRows([p])), [p]); assert.deepEqual([bad, ok.length], [[], 1]); assert.deepEqual(ok[0]!.item, p);
});
test('상품 표: 고친 칸만 바꾸고, 틀린 줄은 까닭을 알려 준다', () => {
  const p = make(), v = make({ id: 'i2', options: [{ name: '크기', values: ['S'] }], variants: [{ key: 'S', add: 0, stock: 2 }] }), head = '상품 번호,상품 이름,정상가,할인가,재고';
  const r = readItems([head, 'i1,새 이름,"13,000",,7', 'i2,옵션 상품,12000,,옵션마다 다름', ',새 상품,5000,,3', 'i1,또,1000,,1', 'zz,남의 것,1000,,1', ',싼 것,50,,1', ',할인,1000,1000,1', ',재고,1000,,-1'].join('\n'), [p, v]);
  assert.deepEqual(r.ok.map((x) => [x.row, x.item.id, x.item.name, x.item.price, x.item.sale, x.item.stock, x.item.status, x.item.sold]), [[2, 'i1', '새 이름', 13000, 0, 7, 'open', 3], [3, 'i2', '옵션 상품', 12000, 0, 5, 'open', 3], [4, '', '새 상품', 5000, 0, 3, 'draft', 0]]);
  assert.equal(r.ok[1]!.item.variants[0]!.stock, 2); assert.deepEqual(r.bad.map((x) => x.row), [5, 6, 7, 8, 9]);
  assert.throws(() => readItems('이름\n잼', []), /상품 이름, 정상가/); assert.throws(() => readItems(`${head}\n${',a,1000,,1\n'.repeat(201)}`, []), /200줄/);
});
test('송장 표: 보낼 차례인 주문만, 택배사 이름으로', () => {
  const list = [order(), order({ id: 'o2', status: 'shipped' }), order({ id: 'o3' })]; assert.equal(shipRows(list).length, 3);
  const r = readShips('주문 번호,택배사,송장번호\no1,CJ대한통운,1234-5678-90\no2,CJ대한통운,1234567890\no3,,\no1,CJ대한통운,1234567890\no3,CJ대한통운,1.23E+13\no3,없는택배,1234567890', list);
  assert.deepEqual(r.ok, [{ row: 2, id: 'o1', carrier: 'cj', no: '1234567890' }]); assert.deepEqual(r.bad.map((x) => x.row), [3, 5, 6, 7]);
});
test('할인권 종류: 첫 주문, 배송비, 산 금액', () => {
  const now = 1000, c = (o: Partial<Coupon>): Coupon => ({ id: 'c', title: '', off: 1000, pct: 0, max: 0, min: 5000, until: now + 1, ...o }), ben = { first: true, spent: 50000 };
  assert.deepEqual([couponCut(c({}), 6000, now), couponCut(c({ kind: 'first' }), 6000, now, 0, ben), couponCut(c({ kind: 'first' }), 6000, now, 0, { first: false, spent: 0 }), couponCut(c({ kind: 'first' }), 6000, now)], [1000, 1000, 0, 0]);
  assert.deepEqual([couponCut(c({ kind: 'tier', spendFrom: 50000 }), 6000, now, 0, ben), couponCut(c({ kind: 'tier', spendFrom: 50001 }), 6000, now, 0, ben), couponCut(c({ kind: 'tier' }), 6000, now, 0, ben)], [1000, 0, 0]);
  const ship = c({ id: 's', kind: 'shipping', off: 0 }); assert.deepEqual([couponCut(ship, 6000, now, 3000), couponCut(ship, 6000, now), couponCut(ship, 4000, now, 3000)], [3000, 0, 0]);
  assert.equal(bestCoupon([c({}), ship], 6000, now, 3000)!.c.id, 's'); assert.equal(bestCoupon([c({}), ship], 6000, now)!.c.id, 'c');
});
test('찾기: 별점과 재고가 있는 옵션', () => {
  const a = make({ stars: 4.6, options: [{ name: '색', values: ['검정', '흰색'] }], variants: [{ key: '검정', add: 0, stock: 1 }, { key: '흰색', add: 0, stock: 0 }] }), b = make({ id: 'i3', stars: 3 }), q: Query = { q: '', category: '', min: 0, max: 0, stock: false, off: false, sort: 'new' }, ids = (o: Partial<Query>) => findProducts([a, b], { ...q, ...o }, new Map(), 0).length;
  assert.deepEqual([ids({}), ids({ stars: 4 }), ids({ option: '검정' }), ids({ option: '흰색' })], [2, 1, 1, 0]);
});
test('일부 취소한 뒤의 합계', () => {
  const s = { shipping: { base: 3000, freeFrom: 15000, jeju: 0, island: 0, islandZips: [] } };
  assert.equal(afterPartial(order(), 0, 1, { shipping: { ...s.shipping, freeFrom: 0 } }), 12900); assert.equal(afterPartial(order(), 0, 2, s), null, '모두 취소는 취소 단추로');
  assert.equal(afterPartial(order({ off: 1000 }), 0, 1, s), null); assert.equal(afterPartial(order({ shipping: null, total: 19800 }), 0, 1, s), 9900);
});
test('매출 빈 날, 새 주문', () => {
  assert.deepEqual(fillSales([{ date: '2026-12-21', count: 1, total: 5 }], '2026-12-20', '2026-12-22').map((x) => x.total), [0, 5, 0]);
  assert.deepEqual([fresh(['a', 'b'], '-,a'), fresh(['a'], null), fresh(['a'], '-')], [['b'], [], ['a']]);
});

test('할인권 칸이 없는 가게 자료도 빈 칸으로 채워 쇼핑몰이 멈추지 않는다', () => {
  const old = { id: 's1' } as NonNullable<Parameters<typeof withCoupons>[0]>;
  assert.deepEqual(withCoupons(old).coupons, []);
  assert.equal(withCoupons({ ...old, coupons: [{ id: 'c1' }] } as typeof old).coupons.length, 1);
  assert.equal(withCoupons(null), null);
});
