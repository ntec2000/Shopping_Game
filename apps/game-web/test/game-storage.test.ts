import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readGameNumber, updateGameRecord } from '../src/games/storage.ts';

test('게임 저장소가 차단되거나 잘못된 숫자여도 기본값을 사용한다', () => {
  assert.equal(readGameNumber(() => { throw new Error('storage blocked'); }, 1000), 1000);
  assert.equal(readGameNumber(() => 'NaN', 0), 0);
  assert.equal(readGameNumber(() => null, 1000), 1000);
  assert.equal(readGameNumber(() => '42', 0), 42);
});

test('보드 기록이 손상되거나 저장소가 막혀도 게임은 종료되고 원본을 덮어쓰지 않는다', () => {
  let written: string | null = null;
  assert.deepEqual(updateGameRecord(() => '{', (v) => { written = v; }, true), [1, 0]);
  assert.equal(written, null);
  assert.deepEqual(updateGameRecord(() => { throw new Error('blocked'); }, (v) => { written = v; }, false), [0, 1]);
  assert.equal(written, null);
  assert.deepEqual(updateGameRecord(() => '[2,3]', (v) => { written = v; }, false), [2, 4]);
  assert.equal(written, '[2,4]');
});
