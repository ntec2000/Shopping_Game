import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MISSIONS, maskName, mondayOf, pickMissions, validCode } from '../src/extras/extras.ts';
import { DEFAULT_GOALS, doneCount, clamp, empty } from '../src/health/health.ts';

test('오늘의 미션: 날짜마다 같은 3개, 서로 다름', () => {
  const a = pickMissions('2026-12-12');
  assert.equal(a.length, 3); assert.equal(new Set(a).size, 3);
  assert.deepEqual(a, pickMissions('2026-12-12'));
  for (const k of a) assert.ok(MISSIONS[k]);
});
test('랭킹 이름은 가림, 월요일 계산', () => {
  assert.match(maskName('00000000-0000-4000-8000-000000000001'), /^까까 회원 [0-9A-F]{4}$/);
  assert.equal(mondayOf('2026-12-12'), '2026-12-07'); // 토요일 → 월요일
  assert.equal(mondayOf('2026-12-07'), '2026-12-07');
  assert.equal(mondayOf('2026-12-13'), '2026-12-07'); // 일요일
});
test('초대 코드 형식', () => {
  assert.ok(validCode('abcd2345')); assert.ok(!validCode('ABCD1234')); assert.ok(!validCode('ABC'));
});
test('건강 체크: 달성 수와 범위', () => {
  assert.equal(doneCount(empty(), DEFAULT_GOALS), 0);
  assert.equal(doneCount({ steps: 6000, water: 8, stretch: 1, meditate: 0, sleep: 7 }, DEFAULT_GOALS), 4);
  assert.equal(doneCount({ ...empty(), sleep: 6.5 }, DEFAULT_GOALS), 0);
  assert.equal(clamp(-5, 0, 10), 0); assert.equal(clamp(Number.NaN, 0, 10), 0); assert.equal(clamp(99, 0, 10), 10);
});

import { balanced, sampleRows, statLine, stats, top, weightedPick, type DrawRow } from '../src/lotto/stats.ts';
test('로또 통계: 횟수·최근·쉰 회차', () => {
  const rows: DrawRow[] = [[1, '', 1, 2, 3, 4, 5, 6, 7], [2, '', 1, 2, 3, 10, 11, 12, 13], [3, '', 1, 20, 21, 22, 23, 24, 25]];
  const s = stats(rows, 2);
  assert.equal(s.count[1], 3); assert.equal(s.count[2], 2); assert.equal(s.count[7], 0); // 보너스는 안 셈
  assert.equal(s.recent[2], 1); assert.equal(s.gap[1], 0); assert.equal(s.gap[4], 2); assert.equal(s.gap[45], 3);
  assert.deepEqual(top(s.count, 2), [1, 2]);
});
test('로또 통계 조합: 6개·중복 없음·고정/제외·균형', () => {
  const s = stats(sampleRows(200));
  for (const mode of ['hot', 'cold', 'mix'] as const) for (let i = 0; i < 50; i++) {
    const l = statLine(s, mode, { fixed: [7], excluded: [1, 2, 3], balance: true });
    assert.equal(new Set(l).size, 6); assert.ok(l.includes(7)); assert.ok(!l.some((n) => n <= 3)); assert.ok(l.every((n) => n >= 1 && n <= 45));
  }
  assert.ok(balanced([1, 2, 30, 31, 40, 41])); assert.ok(!balanced([1, 3, 5, 7, 9, 11]));
  assert.equal(weightedPick([1, 2, 3], () => 1, 5).length, 3);
});
