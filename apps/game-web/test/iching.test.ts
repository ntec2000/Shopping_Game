import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adviceFor, GUA_EASY, GUA_TEXT, lineName, trigrams } from '../src/fortune/iching.ts';

test('주역 자료: 64괘가 모두 있고 위아래 괘와 효 이름이 맞다', () => {
  assert.equal(GUA_TEXT.length, 64); assert.equal(GUA_EASY.length, 64);
  assert.equal(trigrams(1).upper[1], '乾'); assert.equal(trigrams(11).upper[1], '坤'); assert.equal(trigrams(11).lower[1], '乾'); // 泰: 땅 위, 하늘 아래
  assert.equal(trigrams(63).lower[1], '離'); assert.equal(trigrams(63).upper[1], '坎'); // 既濟: 물 위, 불 아래
  assert.equal(lineName(1, 1), '初九'); assert.equal(lineName(2, 6), '上六'); assert.equal(lineName(11, 4), '六四');
  assert.match(adviceFor('health', 29), /의사/);
});
