import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dotsOf, draw, hintLine, makePath, next, shuffle } from '../src/talk/app/welcome-game.ts';
test('웰컴 게임: 한 줄로 잇기는 늘 풀 수 있고 순서를 건너뛸 수 없다', () => {
  for (let k = 0; k < 200; k++) {
    const p = makePath(), dots = dotsOf(p); assert.equal(new Set(p).size, 16); assert.ok(p.every((c, i) => !i || next(p[i - 1]!, c)));
    let line = [p[0]!]; for (const c of p.slice(1)) { const r = draw(line, c, dots); assert.ok(r); line = r; } assert.equal(line.length, 16);
    let h = [p[0]!]; for (let i = 0; i < 15; i++) h = hintLine(h, p); assert.deepEqual(h, p);
  }
  const dots = new Map([[0, 1], [1, 3], [4, 2], [9, 4], [15, 5]]);
  assert.equal(draw([0], 1, dots), null); assert.equal(draw([0], 5, dots), null); assert.deepEqual(draw([0], 4, dots), [0, 4]); assert.deepEqual(draw([0, 4, 5], 4, dots), [0, 4]);
  assert.deepEqual(shuffle([1, 2, 3]).sort(), [1, 2, 3]);
});
