import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readDesk, shopShown, wordsOf } from '../src/talk/desk.ts';
import { adviceOf } from '../src/talk/app/advice.ts';
import { feeOf, type Row } from '../src/talk/app/shop-center.ts';

test('관리자가 정한 것이 없거나 틀리면 막지 않는다', () => {
  const d = readDesk(null);
  assert.equal(d.ai, true); assert.equal(d.review, false); assert.deepEqual(d.notices, []); assert.equal(d.fee.gift, 0); assert.ok(shopShown(d, '!a:t'));
  const bad = readDesk({ ai: 'no', fee: { gift: '5', market: 31, travel: -1 }, words: { trip: [1, 'x'.repeat(13), '부산'] }, notices: [{ id: 1 }, null], shops: [] });
  assert.equal(bad.ai, true); assert.deepEqual(Object.values(bad.fee), [0, 0, 0, 0, 0]); assert.deepEqual(bad.words.trip, ['부산']); assert.equal(bad.notices.length, 0);
});
test('보류한 가게와 심사를 기다리는 가게는 찾기에 나오지 않는다', () => {
  assert.equal(shopShown(readDesk({ shops: { hold: ['!a:t'] } }), '!a:t'), false);
  const d = readDesk({ shops: { review: true, hold: ['!a:t'], ok: ['!b:t'] } });
  assert.deepEqual(['!a:t', '!b:t', '!c:t'].map((x) => shopShown(d, x)), [false, true, false]);
});
test('낱말은 8개, 12자까지', () => {
  assert.deepEqual(wordsOf(' 부산, 호캉스 ,부산,'), ['부산', '호캉스']); assert.deepEqual(wordsOf(''), []);
  assert.equal(wordsOf('1,2,3,4,5,6,7,8,9'), null); assert.equal(wordsOf('가'.repeat(13)), null);
});
test('관리자가 더한 낱말로도 답장 조언을 고른다', () => {
  const w = { trip: ['호캉스'], birthday: [], quote: ['도배'] };
  assert.equal(adviceOf(['우리 호캉스 갈래?'], w).kind, 'trip'); assert.equal(adviceOf(['우리 호캉스 갈래?']).kind, 'none');
  assert.equal(adviceOf(['방 도배 해야 해'], w).kind, 'quote'); assert.equal(adviceOf(['이사 언제 해?']).kind, 'quote');
});
test('수수료는 돌려준 돈을 뺀 매출에서 길마다 셈한다', () => {
  const r = (ch: Row['ch'], won: number, back = 0): Row => ({ shop: 's', day: '2026-12-20', ch, n: 1, won, back, got: 0 }), fee = { market: 5, offline: 0, delivery: 8.5, gift: 0, travel: 6 };
  assert.equal(feeOf([r('parcel', 10000), r('quote', 10000, 4000), r('pickup', 9999), r('delivery', 1000), r('trip', 100)], fee), 500 + 300 + 0 + 85 + 6);
});
