import { test } from 'node:test';
import assert from 'node:assert/strict';
import { auctionRecords, emptyMemo, recordSummary, watchAlerts } from '../src/auction/mybox.ts';
import type { BidRoom } from '../src/api/bid-mock.ts';

const now = Date.UTC(2026, 11, 18, 14, 0);
const room = (o: Partial<BidRoom>): BidRoom => ({ id: 'r1', item: { name: '딸기', emoji: '🍓' }, startPrice: 3000, step: 100, top: 3000, leader: null, leaderMe: false,
  startsAt: new Date(now - 200_000).toISOString(), endsAt: new Date(now + 100_000).toISOString(), status: 'live', bids: [], watchers: 1, myMax: null, watching: true, winPoints: 300, ...o });

test('관심 방 마감 1분 전 알림은 한 번만', () => {
  let r = watchAlerts([room({})], now, emptyMemo());
  assert.equal(r.messages.length, 0, '아직 100초 남음');
  r = watchAlerts([room({})], now + 50_000, r.memo);
  assert.match(r.messages[0]!, /마감 1분 전/);
  r = watchAlerts([room({})], now + 55_000, r.memo);
  assert.equal(r.messages.length, 0, '두 번 보내지 않음');
  assert.equal(watchAlerts([room({ watching: false })], now + 50_000, emptyMemo()).messages.length, 0, '관심 아니면 안 보냄');
});

test('내가 1등에서 밀리면 알림', () => {
  const me = { nick: '나', amount: 3100, at: '', me: true };
  let r = watchAlerts([room({ watching: false, bids: [me], top: 3100, leaderMe: true })], now, emptyMemo());
  assert.equal(r.messages.length, 0);
  r = watchAlerts([room({ watching: false, bids: [me], top: 3200, leaderMe: false })], now, r.memo);
  assert.match(r.messages[0]!, /3,200P로 더 높게/);
  r = watchAlerts([room({ watching: false, bids: [me], top: 3200, leaderMe: false })], now, r.memo);
  assert.equal(r.messages.length, 0);
});

test('포인트 내역에서 경매 기록만', () => {
  const e = (reason: string, amount: number, at: string) => ({ id: reason, at, amount, reason, balanceAfter: 0 });
  const recs = auctionRecords([e('실시간 경매 참가', 50, '2026-12-17T01:00:00Z'), e('실시간 경매 낙찰', 300, '2026-12-18T01:00:00Z'), e('출석 1일차', 3000, '2026-12-18T00:00:00Z'),
    e('경매 게임 낙찰 미션', 100, '2026-12-16T01:00:00Z'), e('실시간 낙찰', 300, '2026-12-15T01:00:00Z'), e('교환: 게임 아이템 할인권 1장', -2000, '2026-12-18T02:00:00Z')]);
  assert.deepEqual(recs.map((r) => r.kind), ['win', 'join', 'mission', 'win']);
  assert.deepEqual(recordSummary(recs), { wins: 3, joins: 1, points: 750 });
});
