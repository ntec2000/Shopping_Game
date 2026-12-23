import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityDrops, claimDaily, harvest, newFarm, plant, progress, water, CROPS, DAILY_DROPS, STREAK_BONUS } from '../src/farm/farm.ts';

test('텃밭: 하루 한 번 물방울, 3일 연속 보너스, 끊기면 다시 1일', () => {
  let s = newFarm();
  let r = claimDaily(s, '2026-12-10'); assert.equal(r.got, DAILY_DROPS); s = r.state;
  assert.equal(claimDaily(s, '2026-12-10').got, 0);
  s = claimDaily(s, '2026-12-11').state;
  r = claimDaily(s, '2026-12-12'); assert.equal(r.got, DAILY_DROPS + STREAK_BONUS); assert.equal(r.state.streak, 3); s = r.state;
  r = claimDaily(s, '2026-12-14'); assert.equal(r.state.streak, 1); assert.equal(r.got, DAILY_DROPS);
});
test('텃밭: 심기·물주기·수확, 목표 넘겨 물 쓰지 않음', () => {
  let s = { ...newFarm(), drops: 1000 };
  assert.throws(() => water(s));
  s = plant(s, 'tomato'); assert.throws(() => plant(s, 'berry'));
  s = water(s, 1000);
  assert.equal(s.grow, CROPS[0]!.goal); assert.equal(s.drops, 1000 - CROPS[0]!.goal / 10);
  assert.ok(progress(s).ready); assert.equal(progress(s).stage, 5); assert.throws(() => water(s));
  const h = harvest(s); assert.equal(h.points, CROPS[0]!.points); assert.equal(h.state.crop, null); assert.equal(h.state.harvests, 1);
  assert.throws(() => harvest(h.state));
});

import { quizFor, rankByInterest } from '../src/interests/interests.ts';
test('관심사: 퀴즈 분야 중복 없이, 맞는 홍보 문구를 앞으로', () => {
  assert.deepEqual(quizFor(['money', 'health']), ['economy', 'discount', 'currency', 'body', 'food', 'sports']);
  const lines = [{ t: 'a' }, { t: 'b', tags: ['health' as const] }, { t: 'c', tags: ['money' as const] }];
  assert.deepEqual(rankByInterest(lines, ['money']).map((l) => l.t), ['c', 'a', 'b']);
  assert.deepEqual(rankByInterest(lines, []).map((l) => l.t), ['a', 'b', 'c']);
});

test('텃밭: 활동 물방울은 종류별 하루 최대까지', () => {
  assert.equal(activityDrops([]), 0);
  assert.equal(activityDrops(['attendance', 'quiz', 'quiz', 'unknown']), 7);
  assert.equal(activityDrops(Array(30).fill('quiz')), 10);
  assert.equal(activityDrops(['video', 'video', 'video', 'video']), 9);
});
