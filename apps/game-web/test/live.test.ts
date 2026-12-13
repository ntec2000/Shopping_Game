import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fnv, liveId, liveStart, liveView, livePlan } from '../src/api/live-sim.ts';

const items = [{ id: 'a', name: '상품 A', startPrice: 100_000 }, { id: 'b', name: '상품 B', startPrice: 50_000 }];
const S = Date.parse('2026-12-11T05:30:00Z'); // KST 14:30

test('FNV 해시는 서버(PHP)와 같다', () => {
  assert.equal(fnv('win:202612111430'), 2829638408);
  assert.equal(fnv('item:202612111430'), 1443289041);
});

test('회차 번호는 KST 시작 시각', () => {
  assert.equal(liveId(S), '202612111430');
  assert.equal(liveStart('202612111430'), S);
  assert.equal(liveStart('202612111431'), null);
});

test('사전 신청 → 진행 → AI 낙찰 순서', () => {
  const p = livePlan(liveId(S), items);
  assert.ok(p.ai >= 10 && p.ai <= 1000);
  assert.equal(liveView(S, S - 25 * 60_000, items, undefined).status, 'soon');
  assert.equal(liveView(S, S - 5 * 60_000, items, undefined).status, 'open');
  const live = liveView(S, S + 12_000, items, undefined);
  assert.equal(live.status, 'live'); assert.equal(live.step, 2);
  assert.ok(live.price < live.startPrice && live.price >= live.floorPrice);
  const end = liveView(S, S + 599_000, items, undefined);
  assert.equal(end.status, 'ended'); assert.equal(end.winner?.kind, 'AI'); assert.match(end.winner!.label, /^입찰자 \d{4}$/);
});

test('내가 먼저 낙찰하면 그 가격으로 끝난다', () => {
  const v = liveView(S, S + 60_000, items, { registered: true, entries: [S + 1000], winner: { kind: 'USER', mine: true, price: 90_000, at: S + 20_000 } });
  assert.equal(v.status, 'ended'); assert.equal(v.winner?.kind, 'ME'); assert.equal(v.step, 4); assert.equal(v.real, 1);
});
