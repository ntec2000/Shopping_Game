import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bowlingScore, bowlingState, canFound, canStack, dartScore, makeMaze, nonoClue, slide, slideRow, yachtBonus, yachtScore } from '../src/games/3d/rules.ts';

test('볼링 점수: 퍼펙트 300, 전부 거터 0, 스페어 보너스', () => {
  assert.equal(bowlingScore(new Array(12).fill(10))[9], 300);
  assert.equal(bowlingScore(new Array(20).fill(0))[9], 0);
  assert.equal(bowlingScore(new Array(21).fill(5))[9], 150);
  assert.deepEqual(bowlingScore([10, 3, 4]).slice(0, 3), [17, 24, null]);
  assert.deepEqual(bowlingScore([7, 3]).slice(0, 1), [null]); // 스페어는 다음 공을 봐야 끝
});
test('볼링 진행: 10프레임 스트라이크면 세 번째 공', () => {
  assert.deepEqual(bowlingState([]), { frame: 0, ball: 0, done: false });
  assert.deepEqual(bowlingState([10]), { frame: 1, ball: 0, done: false });
  assert.deepEqual(bowlingState([3]), { frame: 0, ball: 1, done: false });
  const nine = new Array(18).fill(0);
  assert.equal(bowlingState([...nine, 3, 4]).done, true);
  assert.equal(bowlingState([...nine, 10, 4]).done, false);
  assert.equal(bowlingState([...nine, 10, 4, 3]).done, true);
  assert.equal(bowlingState([...nine, 6, 4, 3]).done, true);
});
test('다트 점수: 불·트리플·더블·빗나감', () => {
  assert.equal(dartScore(0, 0).score, 50);
  assert.equal(dartScore(0, 12 / 170).score, 25);
  assert.equal(dartScore(0, 103 / 170).score, 60); // 위쪽 20 트리플
  assert.equal(dartScore(0, 166 / 170).score, 40); // 20 더블
  assert.equal(dartScore(.5, 0).score, 6); // 오른쪽은 6
  assert.equal(dartScore(0, -.5).score, 3); // 아래는 3
  assert.equal(dartScore(0, 1.05).score, 0);
});
test('미로: 시작과 끝이 이어져 있다', () => {
  for (let k = 0; k < 20; k++) {
    const g = makeMaze(6), S = g.length, seen = new Set(['1,1']), q = [[1, 1]];
    while (q.length) { const [x, y] = q.pop()!; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x! + dx!, ny = y! + dy!; if (g[ny]?.[nx] === 0 && !seen.has(`${nx},${ny}`)) { seen.add(`${nx},${ny}`); q.push([nx, ny]); } } }
    assert.ok(seen.has(`${S - 2},${S - 2}`));
  }
});
test('2048 밀기: 한 번에 한 번만 합친다', () => {
  assert.deepEqual(slideRow([2, 2, 2, 2]), [[4, 4, 0, 0], 8]);
  assert.deepEqual(slideRow([2, 0, 2, 4]), [[4, 4, 0, 0], 4]);
  assert.deepEqual(slideRow([4, 4, 8, 0]), [[8, 8, 0, 0], 8]);
  const b = [[0, 0, 0, 2], [0, 0, 0, 2], [0, 0, 0, 0], [0, 0, 0, 0]];
  assert.equal(slide(b, 1).board[0]![3], 4);
  assert.equal(slide(b, 3).board[3]![3], 4);
  assert.equal(slide(b, 2).moved, false);
});
test('요트 주사위 족보', () => {
  assert.equal(yachtScore([5, 5, 5, 5, 5], 11), 50);
  assert.equal(yachtScore([1, 2, 3, 4, 5], 10), 30);
  assert.equal(yachtScore([1, 2, 3, 4, 6], 9), 15);
  assert.equal(yachtScore([2, 2, 3, 3, 3], 8), 13);
  assert.equal(yachtScore([2, 2, 2, 2, 3], 7), 11);
  assert.equal(yachtScore([2, 2, 2, 2, 3], 1), 8);
  assert.equal(yachtBonus([3, 6, 9, 12, 15, 18, null, null, null, null, null, null]), 35);
});
test('네모 로직 힌트·카드 쌓기 규칙', () => {
  assert.deepEqual(nonoClue([1, 1, 0, 1, 0, 0, 1, 1]), [2, 1, 2]);
  assert.deepEqual(nonoClue([0, 0, 0]), [0]);
  assert.equal(canStack({ r: 7, s: 0 }, { r: 6, s: 1 }), true); // 검정 8 위에 빨강 7
  assert.equal(canStack({ r: 7, s: 0 }, { r: 6, s: 3 }), false);
  assert.equal(canStack(undefined, { r: 12, s: 2 }), true); // 빈 줄엔 K
  assert.equal(canFound(undefined, { r: 0, s: 2 }), true);
  assert.equal(canFound({ r: 0, s: 2 }, { r: 1, s: 1 }), false);
});
