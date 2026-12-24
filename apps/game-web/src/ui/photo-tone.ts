/** 사진 꾸미기의 계산: 색 맞춤, 필터 값, 비율대로 자를 자리. 화면이 없어도 되는 것만 둔다 */
/** 모두 -100~100. 0이면 그대로. fade는 물 빠진 느낌, edge는 가장자리 어둡게(0~100) */
export interface Tone { bright: number; contrast: number; color: number; warm: number; fade: number; edge: number }
export const FLAT: Tone = { bright: 0, contrast: 0, color: 0, warm: 0, fade: 0, edge: 0 };
const T = (bright: number, contrast: number, color: number, warm: number, fade = 0, edge = 0): Tone => ({ bright, contrast, color, warm, fade, edge });
export const FILTERS: readonly (readonly [string, Tone])[] = [['원본', FLAT], ['맑게', T(14, 8, 14, -4)], ['화사하게', T(20, -4, 10, 8)], ['맛있게', T(8, 12, 30, 18)], ['따뜻하게', T(4, 0, 8, 30)], ['시원하게', T(6, 6, 4, -30)], ['필름', T(4, -10, -16, 14, 34, 20)], ['추억', T(2, -8, -34, 30, 26, 34)], ['진하게', T(-4, 28, 22, 4, 0, 14)], ['차분하게', T(0, -6, -36, 2, 14)], ['흑백', T(4, 12, -100, 0)], ['진한 흑백', T(-2, 42, -100, 0, 0, 26)]];
export const SLIDERS: readonly (readonly [keyof Tone, string, number])[] = [['bright', '밝기', -100], ['contrast', '대비', -100], ['color', '색 진하기', -100], ['warm', '색온도', -100], ['fade', '물 빠짐', 0], ['edge', '가장자리 어둡게', 0]];
const lim = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** 필터를 세기만큼 줄이고 손으로 맞춘 값을 더한다 */
export const mixTone = (f: Tone, power: number, own: Tone): Tone => Object.fromEntries(SLIDERS.map(([k, , low]) => [k, lim(Math.round(f[k] * power / 100 + own[k]), low, 100)])) as unknown as Tone;

/** 픽셀 색을 바꾼다(배열을 그대로 고친다) */
export function applyTone(d: Uint8ClampedArray, w: number, h: number, t: Tone) {
  if (Object.values(t).every((v) => !v)) return;
  const con = t.contrast >= 0 ? 1 + t.contrast / 100 : 1 + t.contrast / 160, up = t.bright * .75, sat = 1 + t.color / 100, wr = t.warm * .3, fade = t.fade / 100, edge = t.edge / 100, cx = w / 2, cy = h / 2, far = cx * cx + cy * cy || 1;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    let r = d[i]!, g = d[i + 1]!, b = d[i + 2]!; const l = r * .299 + g * .587 + b * .114;
    r = l + (r - l) * sat + wr; g = l + (g - l) * sat; b = l + (b - l) * sat - wr;
    const dark = edge ? 1 - edge * .75 * (((x - cx) ** 2 + (y - cy) ** 2) / far) ** 1.500 : 1, fix = (v: number) => { const n = (v - 128) * con + 128 + up; return (n + (n * .72 + 46 - n) * fade) * dark; };
    d[i] = fix(r); d[i + 1] = fix(g); d[i + 2] = fix(b);
  }
}

/** 가로/세로. 0은 사진 그대로 */
export const RATIOS: readonly (readonly [string, number, string])[] = [['원본', 0, '그대로'], ['1:1', 1, '정사각'], ['4:5', .8, '피드'], ['9:16', 9 / 16, '스토리'], ['3:4', .75, '세로'], ['4:3', 4 / 3, '가로'], ['16:9', 16 / 9, '영상 표지'], ['1.91:1', 1.91, '링크']];
export interface Crop { ratio: number; /** 1~4 */ zoom: number; /** 자를 자리의 가운데, 0~1 */ x: number; y: number }
/** 사진 안에서 자를 네모. 밖으로 나가지 않게 가운데를 민다 */
export function cropBox(w: number, h: number, c: Crop) {
  const r = c.ratio || w / h, z = lim(c.zoom, 1, 4), cw = Math.min(w, h * r) / z, ch = cw / r, x = lim(c.x * w - cw / 2, 0, w - cw), y = lim(c.y * h - ch / 2, 0, h - ch);
  return { x, y, w: cw, h: ch };
}
/** 비스듬히 돌릴 때 빈 귀퉁이가 안 보이게 키울 배율 */
export const tiltScale = (deg: number, w: number, h: number) => { const a = Math.abs(deg) * Math.PI / 180; return Math.cos(a) + Math.sin(a) * Math.max(w / h, h / w); };
