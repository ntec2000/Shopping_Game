import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canGift, giftTotal, inPrice } from '../src/mall/gift.ts';
import { cleanProduct } from '../src/mall/product.ts';

const ship = { base: 3000, freeFrom: 30_000, jeju: 3000, island: 5000, islandZips: [] };
test('선물 가게: 가게가 켠 배송 상품만 선물할 수 있다', () => {
  const p = cleanProduct({ category: '식품', gift: true });
  assert.equal(canGift(p, { shipping: ship }, false), true);
  assert.equal(canGift(p, {}, false), false, '택배가 없는 가게');
  assert.equal(canGift(cleanProduct({ category: '식품' }), { shipping: ship }, false), false, '켜지 않은 상품');
  assert.equal(canGift({ category: '서비스·이용권', gift: true }, { shipping: ship }, true), false);
  assert.equal(canGift({ category: '굿즈', gift: true }, { shipping: ship }, false), false, '굿즈 샵이 꺼져 있을 때');
});
test('선물 가게: 낼 돈과 값 거르기', () => {
  assert.equal(giftTotal(29_990, { shipping: ship }), 32_990); assert.equal(giftTotal(30_000, { shipping: ship }), 30_000);
  assert.equal(giftTotal(50_000, { shipping: { ...ship, freeFrom: 0 } }), 53_000, '무료 기준이 없는 가게');
  assert.ok(inPrice(9000, '0-10000') && !inPrice(9000, '10000-30000') && inPrice(900_000, '50000-0') && inPrice(1, ''));
});
