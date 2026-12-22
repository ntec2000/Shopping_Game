import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closedAt, readSet } from '../src/talk/work-data.ts';

test('마감한 달: 한국 시각으로 달을 보고, 틀린 값은 버린다', () => {
  const set = readSet({ closed: ['2026-11', '2026-13', 'x', 5] });
  assert.deepEqual(set.closed, ['2026-11']);
  assert.equal(closedAt(set, Date.parse('2026-11-30T23:30:00+09:00')), true);
  assert.equal(closedAt(set, Date.parse('2026-12-01T00:10:00+09:00')), false);
  assert.equal(closedAt(set, Date.parse('2026-10-31T15:30:00Z')), true); // 한국 11월 1일 0시 30분
});
