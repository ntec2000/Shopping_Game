import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addRecent, recentIds } from '../src/games/recent.ts';

test('최근 게임은 중복 없이 다섯 개를 보존하고 잘못된 원본은 변경 대상으로 삼지 않는다', () => {
  assert.deepEqual(recentIds(null), []);
  assert.equal(recentIds('{'), null);
  assert.equal(recentIds('[1]'), null);
  assert.deepEqual(addRecent(['a', 'b', 'c', 'd', 'e'], 'b'), ['b', 'a', 'c', 'd', 'e']);
});
