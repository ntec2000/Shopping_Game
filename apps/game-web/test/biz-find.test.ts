import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BIZ } from '../src/talk/app/biz.ts';
import { catOf, findBiz, FIRST } from '../src/talk/app/biz-find.ts';
import { promoOf } from '../src/talk/app/promo.ts';

test('업종 찾기: 낱말로 소분류를 찾고, 가게 종류를 업종에서 정한다', () => {
  assert.equal(findBiz(BIZ, '김밥')[0]!.name, '김밥·분식'); assert.deepEqual(findBiz(BIZ, ' '), []); assert.equal(findBiz(BIZ, '없는업종말').length, 0); assert.ok(findBiz(BIZ, '용').length <= 12);
  for (const x of findBiz(BIZ, '세차')) { const [k, m, s] = x.code.split('.'); assert.equal(BIZ[k!]![1][Number(m)]![1][Number(s)], x.name); }
  assert.ok(FIRST.every((k) => BIZ[k]));
  assert.deepEqual(['K01.0.0', 'K01.15.0', 'K13.0.0', 'K17.4.0', 'K17.2.0', 'K19.0.0', 'K21.1.0', 'K09.0.0'].map((c) => catOf(c, BIZ)), ['food', 'truck', 'beauty', 'move', 'repair', 'stay', 'home', 'etc']);
});
test('광고줄: 관리자가 바꾼 광고는 그대로, 처음 글이면 홍보 페이지가 돌아가며 나온다', () => {
  const ad = { id: 'line-talk', title: '까까바톡', body: '톡하고 게임하고 포인트 모아요', img: '', href: '' };
  assert.deepEqual([promoOf(ad, 0)![0], promoOf(ad, 1)![0]], ['owner', 'partner']); assert.equal(promoOf({ ...ad, body: '새 글' }, 0), null); assert.equal(promoOf({ ...ad, href: '#/mall' }, 0), null); assert.equal(promoOf({ ...ad, id: 'line-app', body: '동네 가게 할인을 한곳에서' }, 7)![0], 'guest');
});
