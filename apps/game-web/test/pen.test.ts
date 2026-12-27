import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addStroke, nibWidth, PENS, redo, undo, widthOf, type Stroke, type Undo } from '../src/ui/pen-ink.ts';
test('색연필: 되돌리기와 다시 하기, 굵기', () => {
  const s = (size: number): Stroke => ({ tool: 'pencil', color: 'red', size, pts: [[0, 0]] }); let u: Undo = { done: [], gone: [] };
  u = addStroke(addStroke(u, s(1)), s(2)); u = undo(u); assert.deepEqual([u.done.length, u.gone.length], [1, 1]); u = redo(u); assert.equal(u.done.at(-1)!.size, 2);
  u = addStroke(undo(u), s(3)); assert.equal(u.gone.length, 0, '새로 그으면 다시 하기는 비운다'); assert.equal(undo({ done: [], gone: [] }).done.length, 0);
  for (const [t] of PENS) { assert.ok(widthOf(t, 100, 1000, 800) > widthOf(t, 1, 1000, 800)); assert.ok(widthOf(t, 0, 10, 10) >= 1); }
  assert.ok(widthOf('ball', 30, 1600, 1600) > widthOf('ball', 30, 400, 400), '큰 사진에서는 그만큼 굵게'); assert.ok(nibWidth(10, 0) > nibWidth(10, 200));
});
