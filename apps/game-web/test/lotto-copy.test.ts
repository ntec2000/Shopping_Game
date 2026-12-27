import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyLine } from '../src/lotto/copy.ts';

test('복사 성공과 권한 거부를 구별한다', async () => {
  let copied = '';
  assert.equal(await copyLine([1, 2, 3, 4, 5, 6], async (s) => { copied = s; }), true);
  assert.equal(copied, '1, 2, 3, 4, 5, 6');
  assert.equal(await copyLine([1], async () => { throw new Error('denied'); }), false);
  assert.equal(await copyLine([1]), false);
});
