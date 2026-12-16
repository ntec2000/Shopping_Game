import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { couponCodeFromQr } from '../src/market/coupon-qr.ts';

test('coupon QR accepts only a code or the same site owner URL', () => {
  const parse = (s: string) => couponCodeFromQr(s, 'https://kkakkaba.com', '/reward/');
  assert.equal(parse('ABCDEFGH23'), 'ABCDEFGH23');
  assert.equal(parse('https://kkakkaba.com/reward/#/owner?redeem=ABCDEFGH23'), 'ABCDEFGH23');
  assert.equal(parse('https://example.com/reward/#/owner?redeem=ABCDEFGH23'), null);
  assert.equal(parse('https://kkakkaba.com/other/#/owner?redeem=ABCDEFGH23'), null);
  assert.equal(parse('https://kkakkaba.com/reward/#/prize?redeem=ABCDEFGH23'), null);
  assert.equal(parse('ABCDEFGH01'), null);
});
