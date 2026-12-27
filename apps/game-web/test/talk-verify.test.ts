import assert from 'node:assert/strict';
import { test } from 'node:test';
import { batches } from '../src/talk/earn-data.ts';

test('확인할 글: 방마다 20개씩, 9분 지난 글은 뺀다', () => {
  const now = 10_000_000, at = (room: string, n: number, t = now) => Array.from({ length: n }, (_, i) => ({ room, id: `$${room}${i}`, at: t }));
  const b = batches([...at('a', 45), ...at('b', 1), ...at('c', 3, now - 540_000)], now);
  assert.deepEqual(b.map((x) => [x[0]!.room, x.length]), [['a', 20], ['a', 20], ['a', 5], ['b', 1]]);
  assert.equal(new Set(b.flat().map((x) => x.id)).size, 46);
});
