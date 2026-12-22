import { test } from 'node:test';
import assert from 'node:assert/strict';
import { empty, sleepScore, stepCounter, tagCompare } from '../src/health/health.ts';

test('수면 점수·메모 비교·걸음 세기', () => {
  const at = (iso: string) => Date.parse(iso);
  const d = { ...empty(), sleep: 8, rate: 5 };
  assert.equal(sleepScore(d, [at('2026-12-20T14:00:00Z'), at('2026-12-21T14:00:00Z')]), 100); // 매일 밤 11시
  assert.equal(sleepScore({ ...empty() }, []), null);
  const around = sleepScore(d, [at('2026-12-20T14:30:00Z'), at('2026-12-21T15:30:00Z')])!; assert.equal(around, 90); // 자정 앞뒤도 가깝게 본다
  assert.equal(sleepScore({ ...empty(), sleep: 4 }, []), 30); // 시간 0 + 규칙성·만족 기본 15씩
  const r = tagCompare([{ d: { ...empty(), tags: ['커피'] }, score: 50 }, { d: empty(), score: 80 }]); assert.deepEqual(r, [{ tag: '커피', on: 50, off: 80, n: 1 }]);
  const c = stepCounter(); for (let i = 0; i < 10; i++) { c.push(13, i * 500); c.push(9, i * 500 + 250); } assert.equal(c.count, 10);
  const q = stepCounter(); q.push(13, 0); q.push(9, 100); q.push(13, 200); assert.equal(q.count, 1);
});
