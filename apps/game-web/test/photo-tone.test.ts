import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyTone, cropBox, FILTERS, FLAT, mixTone, RATIOS, tiltScale } from '../src/ui/photo-tone.ts';
const px = (r: number, g: number, b: number) => new Uint8ClampedArray([r, g, b, 255]);
test('색 맞춤: 0이면 그대로, 밝기, 흑백, 색온도', () => {
  const a = px(100, 150, 200); applyTone(a, 1, 1, FLAT); assert.deepEqual([...a], [100, 150, 200, 255]);
  const b = px(100, 150, 200); applyTone(b, 1, 1, { ...FLAT, bright: 40 }); assert.deepEqual([...b], [130, 180, 230, 255]);
  const c = px(100, 150, 200); applyTone(c, 1, 1, { ...FLAT, color: -100 }); assert.ok(c[0] === c[1] && c[1] === c[2]);
  const d = px(100, 100, 100); applyTone(d, 1, 1, { ...FLAT, warm: 100 }); assert.ok(d[0]! > d[1]! && d[1]! > d[2]!);
  const e = new Uint8ClampedArray(9 * 4).fill(200); applyTone(e, 3, 3, { ...FLAT, edge: 100 }); assert.ok(e[0]! < e[16]!, '가장자리가 가운데보다 어둡다');
});
test('필터 세기와 손으로 맞춘 값을 합친다', () => {
  const f = FILTERS.find(([n]) => n === '흑백')![1]; assert.equal(mixTone(f, 0, FLAT).color, 0); assert.equal(mixTone(f, 50, { ...FLAT, color: -80 }).color, -100); assert.equal(mixTone(FLAT, 100, { ...FLAT, fade: -5 }).fade, 0);
});
test('자를 자리는 비율이 맞고 사진 밖으로 나가지 않는다', () => {
  for (const [, ratio] of RATIOS) for (const zoom of [1, 2.500, 9]) for (const [x, y] of [[0, 0], [1, 1], [.5, .3]] as const) for (const [w, h] of [[1200, 800], [600, 1500]] as const) {
    const r = cropBox(w, h, { ratio, zoom, x, y }); assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= w + 1e-6 && r.y + r.h <= h + 1e-6); assert.ok(Math.abs(r.w / r.h - (ratio || w / h)) < 1e-6);
  }
  assert.equal(tiltScale(0, 3, 2), 1); assert.ok(tiltScale(20, 3, 2) > 1.4);
});
