import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BadgeStats } from '../src/api/types.ts';
import { BADGES, badgeLevel } from '../src/pages/badges-data.ts';
const shownBadges = (s: BadgeStats) => BADGES.filter((b) => s[b.key] !== undefined);
import type { BadgeStats } from '../src/api/types.ts';

const old: BadgeStats = { attendance: 3, quizAnswered: 0, quizCorrect: 0, quizCategories: 0, quizPerfect: 0, auctionWins: 0, liveEntries: 0, liveWins: 0, videos: 0, miniGames: 0 };
test('옛 서버가 세지 않는 쇼핑 배지는 보이지 않는다', () => {
  assert.equal(shownBadges(old).length, 10);
  assert.deepEqual(shownBadges({ ...old, orders: 0, shops: 0, stampCards: 0, streak: 0 }).length, 14);
});
test('배지 단계는 기준에 닿는 순간 오른다', () => {
  const t = BADGES.find((b) => b.key === 'orders')!.tiers;
  assert.deepEqual([0, 1, 4, 5, 50, 999].map((v) => badgeLevel(v, t)), [0, 1, 1, 2, 4, 4]);
  for (const b of BADGES) assert.match(b.key, /^[A-Za-z]{1,20}$/); // 프로필 진열장이 받는 이름 모양
});
