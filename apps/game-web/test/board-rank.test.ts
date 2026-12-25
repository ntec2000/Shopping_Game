import test from 'node:test';
import assert from 'node:assert/strict';
import { BADGES, justEarned } from '../src/pages/badges-data.ts';
import { boardRankMock } from '../src/api/activity-mock.ts';

test('새 배지는 그 숫자에 닿은 순간에만, 그 활동의 배지만 알린다', () => {
  const names = (kind: string, c: Parameters<typeof justEarned>[1]) => justEarned(kind, c).map((x) => `${x.badge.name} ${x.tier}`);
  assert.deepEqual(names('media', { posts: 20, photoPosts: 1 }), ['이야기꾼 은', '사진 기록가 동']);
  assert.deepEqual(names('post', { posts: 21, photoPosts: 1 }), []);
  assert.deepEqual(names('comment', { posts: 20, comments: 10 }), ['댓글 단짝 동']);
  assert.deepEqual(names('post', { posts: 2, boardDays: 7 }), []); // 날 수는 하루 내내 같아서 알리지 않는다
  assert.deepEqual(names('like', { posts: 1 }), []); assert.deepEqual(names('post', {}), []);
});
test('배지 단계는 오름차순이고 이름과 열쇠가 겹치지 않는다', () => {
  for (const b of BADGES) assert.deepEqual([...b.tiers].sort((a, c) => a - c), b.tiers);
  assert.equal(new Set(BADGES.map((b) => b.key)).size, BADGES.length); assert.equal(new Set(BADGES.map((b) => b.name)).size, BADGES.length);
  for (const b of BADGES) assert.match(b.key, /^[A-Za-z]{1,20}$/); // 프로필 진열장이 받는 모양
});
test('예시 순위: 같은 점수는 같은 순위, 기간 시작 날', () => {
  const v = boardRankMock('month', '2026-12-25'); assert.equal(v.since, '2026-12-01'); assert.deepEqual(v.top.slice(2, 5).map((x) => x.rank), [3, 3, 5]); assert.equal(v.me.rank, 5);
  assert.equal(boardRankMock(undefined, '2026-12-25').since, '2026-12-21');
});
