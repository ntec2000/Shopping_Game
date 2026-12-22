/** 사진 그림 효과. 모두 기기 안에서 픽셀로 처리하고 사진을 밖으로 보내지 않는다 */
export const FX_LIST = [['comic', '만화'], ['pencil', '색연필'], ['water', '수채화'], ['mono', '흑백'], ['warm', '따뜻하게'], ['none', '원본']] as const;
export type PhotoFx = typeof FX_LIST[number][0];
const CSS: Partial<Record<PhotoFx, string>> = { water: 'saturate(1.35) blur(1.2px)', mono: 'grayscale(1) contrast(1.15)', warm: 'sepia(.35) saturate(1.2) brightness(1.04)' };

const lum = (d: Uint8ClampedArray, i: number) => d[i]! * .299 + d[i + 1]! * .587 + d[i + 2]! * .114;
/** 밝기 차이(소벨)로 윤곽 세기 0~255 */
function edges(d: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray {
  const g = new Float32Array(w * h), out = new Uint8ClampedArray(w * h);
  for (let i = 0; i < w * h; i++) g[i] = lum(d, i * 4);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = (dx: number, dy: number) => g[(y + dy) * w + x + dx]!;
    const gx = p(1, -1) + 2 * p(1, 0) + p(1, 1) - p(-1, -1) - 2 * p(-1, 0) - p(-1, 1), gy = p(-1, 1) + 2 * p(0, 1) + p(1, 1) - p(-1, -1) - 2 * p(0, -1) - p(1, -1);
    out[y * w + x] = Math.hypot(gx, gy) / 4;
  }
  return out;
}
/** 픽셀 효과. 만화는 색을 몇 단계로 줄이고 윤곽을 검게, 색연필은 흰 종이에 윤곽만 연한 색으로 */
export function pixelFx(d: Uint8ClampedArray, w: number, h: number, fx: PhotoFx, steps = 5): void {
  if (fx !== 'comic' && fx !== 'pencil' && fx !== 'water') return;
  const e = edges(d, w, h), q = 255 / (steps - 1);
  for (let i = 0; i < w * h; i++) {
    const k = i * 4, line = e[i]!;
    if (fx === 'pencil') { const shade = 255 - Math.min(255, line * 2.2); for (let c = 0; c < 3; c++) d[k + c] = shade + (255 - shade) * .15 + (d[k + c]! - 128) * .12; continue; }
    for (let c = 0; c < 3; c++) d[k + c] = Math.round(d[k + c]! / q) * q;
    if (fx === 'comic' && line > 38) d[k] = d[k + 1] = d[k + 2] = 25;
  }
}
/** 사진을 캔버스에 효과와 함께 그린다. 긴 쪽 max 픽셀 */
export function drawFx(cv: HTMLCanvasElement, img: HTMLImageElement, fx: PhotoFx, max = 640): void {
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), w = Math.round(img.naturalWidth * s), h = Math.round(img.naturalHeight * s);
  cv.width = w; cv.height = h; const x = cv.getContext('2d', { willReadFrequently: true })!;
  x.filter = CSS[fx] ?? 'none'; x.drawImage(img, 0, 0, w, h); x.filter = 'none';
  if (fx === 'comic' || fx === 'pencil' || fx === 'water') { const p = x.getImageData(0, 0, w, h); pixelFx(p.data, w, h, fx, fx === 'water' ? 8 : 5); x.putImageData(p, 0, 0); }
}

export interface Beauty { smooth: number; bright: number; warm: number; blush: number; eyes?: number; slim?: number; lip?: number; lipColor?: string } // eyes·slim은 얼굴 점을 찾았을 때만 // 0~1. 기본은 약하게 해서 본인으로 보이게
export const BEAUTY: [string, Beauty][] = [['자연스럽게', { smooth: .4, bright: .25, warm: .2, blush: .1 }], ['젊게', { smooth: .7, bright: .3, warm: .15, blush: .12, eyes: .15, slim: .15 }], ['예쁘게', { smooth: .55, bright: .3, warm: .2, blush: .35, eyes: .3, slim: .35 }], ['환하게', { smooth: .35, bright: .6, warm: .1, blush: .1 }]];
export const scaleBeauty = (b: Beauty, k: number): Beauty => ({ smooth: b.smooth * k, bright: b.bright * k, warm: b.warm * k, blush: b.blush * k, eyes: (b.eyes ?? 0) * k, slim: (b.slim ?? 0) * k });
/** 피부처럼 보이는 색(붉은 기 > 초록 > 파랑)인지. 얼굴 위치를 모르니 색으로만 고른다 */
const skin = (r: number, g: number, b: number) => r > 80 && g > 40 && b > 20 && r > g && g > b && r - b > 15 && Math.abs(r - g) > 10;
/** 얼굴 보정: 피부만(mask가 있으면 얼굴 점으로 만든 피부 자리만) 매끈하게(가로세로 평균 흐림을 섞음), 밝게, 따뜻하게, 볼 색. 원본 배열을 바꾼다 */
export function beautify(d: Uint8ClampedArray, w: number, h: number, o: Beauty, mask?: Uint8ClampedArray): void {
  const src = d.slice(), r = 2;
  const blur = (out: Float32Array, horiz: boolean, from: ArrayLike<number>) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const xx = horiz ? x + k : x, yy = horiz ? y : y + k; if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; s += from[(yy * w + xx) * 4 + c]!; n++; } out[(y * w + x) * 4 + c] = s / n; } };
  const a = new Float32Array(src.length), b = new Float32Array(src.length); if (o.smooth > 0) { blur(a, true, src); blur(b, false, a); }
  for (let i = 0; i < w * h; i++) {
    const k = i * 4, R = src[k]!, G = src[k + 1]!, B = src[k + 2]!, isSkin = mask ? mask[i]! / 255 : skin(R, G, B) ? 1 : 0;
    for (let c = 0; c < 3; c++) {
      let v = src[k + c]!;
      if (isSkin && o.smooth > 0) v += (b[k + c]! - v) * Math.min(.7, o.smooth * .7) * isSkin * Math.max(0, 1 - Math.abs(b[k + c]! - v) / 45); // 결을 조금 남기고, 차이가 큰 경계(눈썹·점)는 덜 흐린다
      v += (255 - v) * o.bright * .18;
      if (c === 0) v += o.warm * 10 + isSkin * o.blush * 12; if (c === 2) v -= o.warm * 8;
      d[k + c] = v;
    }
  }
}
