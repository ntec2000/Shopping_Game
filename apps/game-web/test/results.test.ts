import { test } from 'node:test';
import assert from 'node:assert/strict';
import { offPermille, pct, summarize, type LiveOutcome } from '../src/auction/results.ts';

const r = (id: string, item: string, start: number, win: number, winner: LiveOutcome['winner'] = 'AI'): LiveOutcome =>
  ({ id, startsAt: `2026-12-18T0${id}:00:00Z`, item: { id: item, name: item }, startPrice: start, winPrice: win, winner });

test('할인율·상품별 시세·내 낙찰', () => {
  assert.equal(offPermille({ startPrice: 10000, winPrice: 6000 }), 400);
  assert.equal(pct(400), '40%'); assert.equal(pct(125), '12.5%');
  const s = summarize([r('1', 'a', 10000, 6000), r('2', 'a', 10000, 8000, 'ME'), r('3', 'b', 5000, 2500, 'USER')]);
  assert.equal(s.count, 3); assert.equal(s.mine, 1); assert.equal(s.members, 2);
  assert.equal(s.avgOff, Math.round((400 + 200 + 500) / 3));
  assert.equal(s.best!.item.id, 'b');
  assert.deepEqual(s.items[0], { id: 'a', name: 'a', emoji: undefined, count: 2, avgPrice: 7000, minPrice: 6000, startPrice: 10000, avgOff: 300 });
  assert.equal(summarize([]).best, null);
});
