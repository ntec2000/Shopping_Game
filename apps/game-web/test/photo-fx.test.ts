import test from 'node:test';
import assert from 'node:assert/strict';
import { pixelFx } from '../src/ui/photo-fx.ts';

// 왼쪽 반은 검정, 오른쪽 반은 흰색인 4×3 사진
const img = () => { const d = new Uint8ClampedArray(4 * 3 * 4); for (let i = 0; i < 12; i++) { const v = i % 4 < 2 ? 0 : 255; d.set([v, v, v, 255], i * 4); } return d; };
test('사진 효과: 만화는 색을 단계로 줄이고 경계를 검게, 색연필은 바탕을 밝게', () => {
  const c = img(); pixelFx(c, 4, 3, 'comic');
  assert.equal(c[(1 * 4 + 1) * 4], 25); // 가운데 줄 경계는 검은 윤곽
  assert.ok([0, 63.75, 127.5, 191.25, 255].some((v) => Math.abs(c[0]! - Math.round(v)) <= 1));
  const p = img(); pixelFx(p, 4, 3, 'pencil');
  assert.ok(p[0]! > 200); // 윤곽이 아닌 가장자리는 밝은 종이
  const n = img(); pixelFx(n, 4, 3, 'mono'); assert.deepEqual(n, img()); // 캔버스 필터 효과는 픽셀을 건드리지 않는다
});
import { beautify } from '../src/ui/photo-fx.ts';
test('얼굴 보정: 피부색 점은 주변과 섞여 매끈해지고, 피부가 아닌 파란 곳은 흐려지지 않는다', () => {
  const w = 5, h = 1, d = new Uint8ClampedArray(w * 4); for (let i = 0; i < w; i++) d.set(i === 2 ? [230, 170, 140, 255] : [200, 140, 110, 255], i * 4);
  beautify(d, w, h, { smooth: 1, bright: 0, warm: 0, blush: 0 }); assert.ok(d[8]! < 230 && d[8]! > 200);
  const blue = new Uint8ClampedArray([20, 40, 200, 255, 20, 40, 100, 255]); beautify(blue, 2, 1, { smooth: 1, bright: 0, warm: 0, blush: 0 }); assert.equal(blue[2], 200);
});
