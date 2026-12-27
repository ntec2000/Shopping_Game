import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decode, encode, firstRight, hashOf, norm, readDraw } from '../src/talk/kit/draw.ts';

test('그림 맞히기: 선을 담고 되살리며, 답은 해시로만 맞춘다', async () => {
  const s = encode([[[0, 0], [0.5, 0.5]], [[1, 1]]]); assert.equal(s, '0,0 500,500|999,999');
  assert.deepEqual(decode(s).map((x) => x.length), [2, 1]); assert.deepEqual(decode('1,2 x,3|5000,1'), [[[1 / 999, 2 / 999]]]);
  assert.equal(norm(' 고양 이! '), '고양이');
  const salt = 'abcdefgh1', hash = await hashOf(salt, '고양이'), d = readDraw({ id: 'abcdef12', strokes: s, n: 3, hash, salt })!;
  assert.ok(d); assert.equal(readDraw({ id: 'x', strokes: s, n: 3, hash, salt }), null);
  const msgs = [{ sender: '@b:x', ts: 5, body: '고양이' }, { sender: '@a:x', ts: 20, body: '고양이' }, { sender: '@c:x', ts: 30, body: '강아지' }, { sender: '@b:x', ts: 40, body: '고양 이' }];
  assert.equal((await firstRight(d, '@a:x', 10, msgs))?.ts, 40); // 문제 앞 글과 그린 사람 글은 빼고
});
