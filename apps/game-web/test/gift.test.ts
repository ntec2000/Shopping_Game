import { test } from 'node:test'; import assert from 'node:assert/strict';
import { pointsWrong, readGift, shareOf } from '../src/talk/gift-data.ts';
const id = 'a'.repeat(32);
test('선물 카드: 번호와 종류가 맞을 때만 읽고 글은 정리한다', () => {
  assert.deepEqual(readGift({ id, kind: 'points', to: '@a:x', memo: ' 고마워\u202e ', amount: 99999 }), { id, kind: 'points', to: '@a:x', memo: '고마워' });
  for (const bad of [null, 'x', { id: '../me', kind: 'points' }, { id, kind: 'cash' }, { id: id + 'a', kind: 'coupon' }]) assert.equal(readGift(bad), null);
  assert.equal([...readGift({ id, kind: 'envelope', memo: '가'.repeat(99) })!.memo].length, 30);
});
test('선물 포인트와 봉투 나누기: 서버와 같은 범위', () => {
  assert.equal(pointsWrong(500, 600), ''); for (const [n, b] of [[0, 999], [50, 999], [150, 999], [1100, 9999], [500, 400], [NaN, 999]] as const) assert.ok(pointsWrong(n, b));
  assert.equal(shareOf(1000, 3), 333); assert.equal(shareOf(100, 11), 0); assert.equal(shareOf(1000, 1), 0); assert.equal(shareOf(1000, 21), 0); assert.equal(shareOf(1000, 2.5), 0);
});
