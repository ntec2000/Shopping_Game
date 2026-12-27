import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bidNow, leftSec, LIVE_BID, readBid, wonOf, type BidState } from '../src/talk/live-bid-data.ts';
const ref = { live: 'L1', id: '7', key: 'abc_DEF-1', title: '사과 한 상자' };
test('진행자가 올린 마지막 물건만 보인다', () => {
  const m = (sender: string, x: object, deleted = false) => ({ sender, deleted, content: { [LIVE_BID]: x } });
  const list = [m('@host', ref), m('@host', { ...ref, id: '8' }), m('@bad', { ...ref, id: '9' }), m('@host', { ...ref, id: '10' }, true), m('@host', { ...ref, id: '11', live: 'L2' })];
  assert.equal(bidNow(list, 'L1', (u) => u === '@host')?.id, '8'); assert.equal(bidNow(list, 'L3', () => true), null);
});
test('주소에 끼어들 수 있는 값은 버린다', () => { for (const id of ['../x', '', 7, 'a?b']) assert.equal(readBid({ ...ref, id }), null); });
test('값과 남은 시간', () => {
  assert.equal(wonOf('12,000'), 12000); for (const t of ['', '0', '-1', '1.5', '많이', '100000001']) assert.equal(wonOf(t), null);
  const s = { state: 'open', endsAt: 60_000, serverNow: 50_000 } as BidState; assert.equal(leftSec(s, 1000, 4000), 7); assert.equal(leftSec(s, 0, 99_000), 0); assert.equal(leftSec({ ...s, state: 'closed' }, 0, 0), 0);
});
