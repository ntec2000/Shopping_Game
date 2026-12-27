import { test } from 'node:test'; import assert from 'node:assert/strict';
import { donateWrong, percent } from '../src/market/donate.ts';
import { feedItems } from '../src/ui/live-items.ts';
import { liveFeedSample } from '../src/api/live-feed-sample.ts';
test('기부: 금액 범위와 모인 정도', () => {
  assert.equal(donateWrong(100, 100), ''); for (const [n, b] of [[0, 999], [50, 999], [150, 999], [3100, 9999], [500, 400], [NaN, 999]] as const) assert.ok(donateWrong(n, b));
  assert.equal(percent({ goal: 1000, raised: 999 }), 99); assert.equal(percent({ goal: 1000, raised: 5000 }), 100); assert.equal(percent({ goal: 0, raised: 5 }), 0);
});
test('흐르는 소식: 끈 종류는 빠지고 공지는 남고, 광고와 늦은 시세를 밝힌다', () => {
  const notice = { title: '점검 안내', source: '운영자', urgent: true }, f = liveFeedSample(), all = feedItems([notice], f, []);
  assert.ok(all.some((x) => x.source === '광고')); assert.ok(all.some((x) => /▼0\.31%/.test(x.title) && /지연 시세/.test(x.source)));
  assert.deepEqual(feedItems([notice], f, ['news', 'stock', 'weather', 'show', 'ad']), [notice]); assert.deepEqual(feedItems([], null, []), []);
});
