import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addInterval, covered } from '../src/api/intervals.ts';

test('새 구간만 인정하고 겹치는 구간은 다시 세지 않는다', () => {
  const l: [number, number][] = [];
  assert.equal(addInterval(l, 0, 35_000), 35_000);
  assert.equal(addInterval(l, 10_000, 20_000), 0); // 되감아 다시 본 구간
  assert.equal(addInterval(l, 30_000, 40_000), 5_000); // 일부만 새 구간
  assert.deepEqual(l, [[0, 40_000]]);
  assert.equal(covered(l), 40_000);
});

test('떨어진 구간은 따로 저장하고, 사이를 채우면 병합', () => {
  const l: [number, number][] = [];
  addInterval(l, 0, 5_000);
  addInterval(l, 10_000, 15_000);
  assert.equal(l.length, 2);
  assert.equal(addInterval(l, 4_000, 11_000), 5_000);
  assert.deepEqual(l, [[0, 15_000]]);
});

test('길이 0 이하 구간은 무시', () => {
  const l: [number, number][] = [];
  assert.equal(addInterval(l, 5_000, 5_000), 0);
  assert.equal(addInterval(l, 6_000, 1_000), 0);
  assert.equal(l.length, 0);
});
