import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canPay, leftOf, offRate, refundOf, type PayInfo, type PayOrder } from '../src/pay/pay.ts';
import { newStay, oddBook, putGoods, readShop, type Goods } from '../src/talk/app/shop.ts';

test('결제: 꺼졌거나 모르는 결제 회사면 열지 않고, 환불은 남은 돈까지만', () => {
  const i = (on: boolean, provider: string) => ({ on, provider }) as PayInfo; assert.deepEqual([canPay(i(false, 'test')), canPay(i(true, '')), canPay(i(true, 'constructor')), canPay(i(true, 'test'))], [false, false, false, true]);
  assert.deepEqual([offRate(100), offRate(10)], [90, 99]);
  const o = { amount: 10_000, refunded: 3000, state: 'part' } as PayOrder; assert.equal(leftOf(o), 7000); assert.equal(leftOf({ ...o, state: 'canceled' }), 0);
  assert.deepEqual(['7,000', '7001', '0', '-1', '1.5', '', 'x'].map((t) => refundOf(t, o)), [7000, null, null, null, null, null, null]);
});
test('예약금: 예약 상품에만, 값 안에서만. 가게와 다르면 알아본다', () => {
  const x = { name: '창가 자리', kind: 'food' as const, biz: 'K01.1.1', desc: '', full: 30_000, off: 0, left: -1, st: 'on' as const, gift: '' as const, say: '' }, [g] = putGoods([], { ...x, dep: 10_000 }) as [Goods];
  assert.equal(g.dep, 10_000); assert.throws(() => putGoods([], { ...x, dep: 30_001 })); assert.throws(() => putGoods([], { ...x, kind: 'parcel', dep: 1000 }));
  const s = readShop({ cat: 'food', area: '서울', goods: [g] })!; assert.equal(s.goods[0]!.dep, 10_000);
  const now = Date.now(), b = newStay({ shop: '!a:b', shopName: '가게', start: now + 86_400_000, end: 0, people: 2 }, s.goods[0]!, now); assert.deepEqual([b.price, b.dep, oddBook(s, b, 0), oddBook(s, { ...b, dep: 1 }, 0)], [60_000, 10_000, false, true]);
});
