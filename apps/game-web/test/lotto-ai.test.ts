import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bandShape, consecPairs, features, filterBy, groupBy, lineFeat } from '../src/lotto/classify.ts';
import { buildModel, fitOf, kmeans, patternScore, recommend } from '../src/lotto/ai.ts';
import { sampleRows, type DrawRow } from '../src/lotto/stats.ts';

const seq = (seed: number) => { let x = seed >>> 0; return (n: number) => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x % n; }; };
const rows: DrawRow[] = sampleRows(200, seq(7)).map((r, i) => { r[1] = `20${10 + Math.floor(i / 52)}-01-01`; return r; });

test('분류: 모양 계산', () => {
  assert.equal(bandShape([1, 2, 11, 21, 31, 41]), '2-1-1-1-1');
  assert.equal(consecPairs([1, 2, 3, 10, 20, 30]), 2);
  const f = lineFeat([1, 2, 11, 21, 31, 41], [2, 5, 6, 7, 8, 41]);
  assert.equal(f.odd, 5); assert.equal(f.high, 2); assert.equal(f.sum, 107); assert.equal(f.carry, 2);
});

test('분류: 묶음 합계가 전체 회차와 같고 조건 찾기가 맞다', () => {
  const fs = features(rows);
  assert.equal(fs.length, 200);
  assert.equal(fs[0]!.carry, 0); // 첫 회차는 이월 없음
  for (const k of ['year', 'odd', 'high', 'sumBand', 'bands', 'consec', 'carry', 'sameEnd'] as const)
    assert.equal(groupBy(fs, k).reduce((s, [, c]) => s + c, 0), 200, k);
  const odd3 = filterBy(fs, { odd: '홀3:짝3' });
  assert.ok(odd3.every((f) => f.odd === 3));
  assert.equal(filterBy(fs, {}).length, 200);
});

test('k-평균: 뚜렷한 세 무리를 나눈다', () => {
  const pts = [[0, 0], [0.1, 0], [5, 5], [5.1, 5], [-5, -5], [-5, -5.1]];
  const l = kmeans(pts);
  assert.equal(l[0], l[1]); assert.equal(l[2], l[3]); assert.equal(l[4], l[5]);
  assert.equal(new Set(l).size, 3);
});

test('AI 추천: 규칙에 맞는 줄, 고정·제외 반영, 서로 많이 안 겹침', () => {
  const m = buildModel(rows);
  assert.equal(m.groups.flat().length, 45);
  assert.equal(new Set(m.groups.flat()).size, 45);
  const picks = recommend(m, 5, 'balance', { fixed: [7], excluded: [1, 2, 3] }, seq(3));
  assert.equal(picks.length, 5);
  for (const p of picks) {
    assert.equal(p.nums.length, 6); assert.equal(new Set(p.nums).size, 6);
    assert.ok(p.nums.includes(7)); assert.ok(!p.nums.some((n) => n <= 3));
    assert.ok(p.nums.every((n, i) => i === 0 || n > p.nums[i - 1]!));
    assert.ok(p.fit >= 0 && p.fit <= 100); assert.ok(p.reasons.length >= 3);
  }
  for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) assert.ok(picks[i]!.nums.filter((n) => picks[j]!.nums.includes(n)).length <= 3);
  // 흔한 모양이 드문 모양보다 점수가 높다
  assert.ok(patternScore(m, [5, 12, 19, 27, 33, 40]) > patternScore(m, [1, 2, 3, 4, 5, 6]));
  assert.ok(fitOf(m, patternScore(m, [1, 2, 3, 4, 5, 6])) < 10);
});

test('AI 추천: 같은 난수면 같은 결과, 기록이 비어도 동작', () => {
  const m = buildModel(rows);
  assert.deepEqual(recommend(m, 3, 'hot', {}, seq(9)).map((p) => p.nums), recommend(m, 3, 'hot', {}, seq(9)).map((p) => p.nums));
  const empty = buildModel([]);
  assert.equal(recommend(empty, 2, 'cold', {}, seq(1)).length, 2);
});
