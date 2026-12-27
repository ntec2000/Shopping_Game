import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lowerPrice, newListing } from '../src/talk/app/market.ts';

test('값 내림: 판매자만, 지금보다 낮게만, 처음 값을 기억', () => {
  const l = newListing({ id: 'x', seller: '@a:t', title: '의자', body: '튼튼해요', price: 10000, category: 'furniture', photos: ['mxc://t/1'], dong: '' }, 0);
  const d = lowerPrice(l, 8000, '@a:t'); assert.equal(d.price, 8000); assert.equal(d.was, 10000);
  assert.equal(lowerPrice(d, 6000, '@a:t').was, 10000);
  assert.equal(lowerPrice(l, 12000, '@a:t'), l); assert.equal(lowerPrice(l, 5000, '@b:t'), l); assert.equal(lowerPrice(l, 1.5, '@a:t'), l); assert.equal(lowerPrice({ ...l, status: 'sold' }, 1, '@a:t').price, 10000);
});
