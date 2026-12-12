import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityDrops, claimDaily, harvest, newFarm, plant, progress, water, CROPS, DAILY_DROPS, STREAK_BONUS } from '../src/farm/farm.ts';
import { drawAt, drawWinners, rng, weekKey, PRIZES } from '../src/raffle/raffle.ts';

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
test('응모: 한국 시간 주 번호와 일요일 21시 추첨', () => {
  assert.equal(weekKey(Date.parse('2026-12-12T03:00:00Z')), '2026-W50');
  assert.equal(weekKey(Date.parse('2026-12-13T15:30:00Z')), '2026-W51'); // KST 월요일 00:30
  assert.equal(weekKey(Date.parse('2027-01-01T00:00:00Z')), '2026-W53');
  assert.equal(new Date(drawAt(Date.parse('2026-12-12T03:00:00Z'))).toISOString(), '2026-12-13T12:00:00.000Z');
});
test('응모: 같은 시드 같은 결과, 한 사람 한 번, 응모권 비례', () => {
  const entries = Array.from({ length: 100 }, (_, i) => ({ id: `u${i}`, tickets: (i % 7) + 1 }));
  const a = drawWinners('2026-W50', entries), b = drawWinners('2026-W50', [...entries].reverse());
  assert.deepEqual(a, b);
  assert.equal(a.length, PRIZES.reduce((s, p) => s + p.count, 0));
  assert.equal(new Set(a.map((w) => w.id)).size, a.length);
  assert.notDeepEqual(a, drawWinners('2026-W51', entries));
  // 비례: 7장 가진 사람이 1장 가진 사람보다 자주 1등
  const n: Record<string, number> = { one: 0, seven: 0 };
  for (let i = 0; i < 4000; i++) { const w = drawWinners(`s${i}`, [{ id: 'one', tickets: 1 }, { id: 'seven', tickets: 7 }], [{ rank: 1, name: 'x', points: 1, count: 1 }]); n[w[0]!.id]!++; }
  assert.ok(n.seven! / 4000 > 0.82 && n.seven! / 4000 < 0.93, String(n.seven));
  assert.ok(rng('a')() >= 0 && rng('a')() < 1);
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
