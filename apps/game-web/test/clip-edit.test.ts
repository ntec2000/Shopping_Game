import { test } from 'node:test';
import assert from 'node:assert/strict';
import { capAt, fade, newCap, span, wrap } from '../src/talk/app/clip-edit.ts';
test('구간: 1초보다 짧지도 최대보다 길지도 않다', () => {
  assert.deepEqual(span(200, 60, 100, 60, 'from'), [100, 101]); assert.deepEqual(span(200, 60, 0, 150, 'to'), [90, 150]); assert.deepEqual(span(200, 60, 10, 200, 'from'), [10, 70]);
  assert.deepEqual(span(8, 60, 0, 8, 'to'), [0, 8]); assert.deepEqual(span(8, 60, 7.900, 8, 'from'), [7, 8]);
  for (let i = 0; i < 300; i++) { const d = 1 + (i * 7.300) % 180, m = i % 2 ? 'from' : 'to', [a, b] = span(d, 60, (i * 13.700) % (d + 20) - 5, (i * 5.100) % (d + 20), m); assert.ok(a >= 0 && b <= d + 1e-9 && b - a >= .99 && b - a <= 60.01, `${d} ${a} ${b}`); }
});
test('자막: 보일 때, 새 자막 자리, 줄 나누기', () => {
  const caps = [{ from: 1, to: 3, text: '안녕' }, { from: 3, to: 5, text: ' ' }]; assert.equal(capAt(caps, 1).length, 1); assert.equal(capAt(caps, 3).length, 0);
  assert.deepEqual(newCap([{ from: 6, to: 8, text: 'a' }], 4, 20), { from: 4, to: 6, text: '' }); assert.deepEqual(newCap([], 19.900, 20), { from: 19.5, to: 20, text: '' });
  const w = (s: string) => [...s].length; assert.deepEqual(wrap('오늘은 바람이 많이 불어요', w, 7), ['오늘은 바람이', '많이 불어요']); assert.deepEqual(wrap('가나다라마바사', w, 3), ['가나다', '라마바', '사']);
  assert.equal(fade(9.500, 10), .5); assert.equal(fade(1, 10), 1);
});
