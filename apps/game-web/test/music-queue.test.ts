import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextOf } from '../src/ui/music.ts';

test('음악 이어 듣기: 차례, 한 곡 반복, 섞기는 지금 곡을 빼고', () => {
  const l = ['a', 'b', 'c'];
  assert.equal(nextOf(l, 'a', 'all'), 'b'); assert.equal(nextOf(l, 'c', 'all'), 'a'); assert.equal(nextOf(l, 'b', 'one'), 'b');
  assert.equal(nextOf(l, 'a', 'shuffle', 0), 'b'); assert.equal(nextOf(l, 'a', 'shuffle', 0.99), 'c'); assert.equal(nextOf([], 'z', 'all'), 'z');
});
