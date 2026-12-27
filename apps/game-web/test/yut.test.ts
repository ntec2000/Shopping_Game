import { test } from 'node:test';
import assert from 'node:assert/strict';
import { choices, DONE, HOME, landAt, move, newGame, pick, throwOf } from '../src/games/yut-rules.ts';

test('윷놀이: 말판 길, 지름길, 업기, 잡기, 나기', () => {
  assert.equal(throwOf(0), 5); assert.equal(throwOf(3), 3);
  assert.equal(landAt(HOME, 5), 5); assert.equal(landAt(5, 3), 22); assert.equal(landAt(22, 3), DONE); assert.equal(landAt(10, 2), 26);
  assert.equal(landAt(5, 5), 24); assert.equal(landAt(21, 3), 24); assert.equal(landAt(18, 2), DONE); assert.equal(landAt(24, 1), 15);
  let s = newGame(2); s = move(s, 0, 0, 2).s; s = move(s, 0, 1, 2).s; assert.deepEqual(s.pieces[0], [2, 2]); assert.deepEqual(choices(s, 0), [0]); // 업힘
  s = move(s, 0, 0, 3).s; assert.deepEqual(s.pieces[0], [5, 5]);
  const r = move(s, 1, 0, 5); assert.equal(r.caught, true); assert.deepEqual(r.s.pieces[0], [HOME, HOME]); // 모로 잡기
  assert.equal(pick({ pieces: [[3, HOME], [5, HOME]] }, 0, 2), 0); // 잡을 수 있는 말을 고름
});
