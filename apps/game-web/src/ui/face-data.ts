/** 얼굴 특징점 번호(MediaPipe 얼굴 그물 478점)와 그 점으로 하는 계산. 화면·네트워크 없이 시험할 수 있게 따로 둔다 */
export type Pt = [number, number];
export const FACE = {
  oval: [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109],
  eyeL: [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466],
  eyeR: [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246],
  browL: [276, 283, 282, 295, 285, 300, 293, 334, 296, 336],
  browR: [46, 53, 52, 65, 55, 70, 63, 105, 66, 107],
  lips: [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185],
  lipsIn: [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191],
  top: 10, chin: 152, cheekL: 454, cheekR: 234, eyeOutL: 263, eyeOutR: 33, eyeInL: 362, eyeInR: 133, nose: 1, blushL: 280, blushR: 50, earL: 361, earR: 132,
  jaw: [172, 136, 150, 397, 365, 379],
} as const;

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const avg = (p: Pt[], ids: readonly number[]): Pt => { let x = 0, y = 0; for (const i of ids) { x += p[i]![0]; y += p[i]![1]; } return [x / ids.length, y / ids.length]; };

export interface Spot { x: number; y: number; size: number; rot: number }
/** 장식 종류(DECOR 이름)마다 얼굴에 놓을 자리와 크기. 모르는 종류는 빈 목록(손으로 놓기) */
export function decorSpots(kind: string, e: string, p: Pt[]): Spot[] {
  const fw = dist(p[FACE.cheekL]!, p[FACE.cheekR]!), eyeL = p[FACE.eyeOutL]!, eyeR = p[FACE.eyeOutR]!, rot = Math.atan2(eyeL[1] - eyeR[1], eyeL[0] - eyeR[0]);
  const top = p[FACE.top]!, chin = p[FACE.chin]!, h = dist(top, chin) || 1, up: Pt = [(top[0] - chin[0]) / h, (top[1] - chin[1]) / h], side: Pt = [-up[1], up[0]];
  const at = (o: Pt, u: number, s = 0): Pt => [o[0] + (up[0] * u + side[0] * s) * h, o[1] + (up[1] * u + side[1] * s) * h]; // 얼굴 높이 단위: 고개를 돌려도 덜 변한다
  const one = (q: Pt, size: number): Spot => ({ x: q[0], y: q[1], size, rot });
  const head = mid(p[FACE.cheekL]!, p[FACE.cheekR]!), nose = p[FACE.nose]!, hw = Math.max(fw, h * .8);
  // 코가 한쪽으로 쏠린 만큼 고개를 돌린 것(-1~1). 양수면 사진 오른쪽(cheekL 쪽)이 멀어져 가려진다
  const yaw = ((nose[0] - head[0]) * side[0] + (nose[1] - head[1]) * side[1]) / (fw / 2 || 1);
  const both = (r: Spot, l: Spot, far = .2): Spot[] => [...(yaw < -far ? [] : [r]), ...(yaw > far ? [] : [l])];
  if (kind === '안경') return [one(mid(eyeL, eyeR), dist(eyeL, eyeR) * 1.15)];
  if (kind === '모자') return [one(at(head, .7), hw * 1.15)];
  if (kind === '귀걸이') return both(one(at(p[FACE.earR]!, -.06, -.04), hw * .18), one(at(p[FACE.earL]!, -.06, .04), hw * .18));
  if (kind === '머리띠·리본') return e === '🐰' ? [one(at(head, .78), hw * 1.1)] : [one(at(head, .5, yaw > 0 ? -.3 : .3), hw * .4)];
  if (kind === '수염·볼터치') return e === '🥸' ? [one(avg(p, [FACE.eyeInL, FACE.eyeInR, FACE.nose]), fw * 1.05)] : both(one(p[FACE.blushR]!, hw * .2 * (yaw > 0 ? 1 : 1 + yaw)), one(p[FACE.blushL]!, hw * .2 * (yaw < 0 ? 1 : 1 - yaw)), .45);
  return [];
}

/** 눈 크게(eyes)와 턱선 갸름하게(slim), 0~1. 얼굴 둘레 안 픽셀만 옮겨 그린다. 원본 배열을 바꾼다 */
export function faceWarp(d: Uint8ClampedArray, w: number, h: number, p: Pt[], eyes: number, slim: number): void {
  if (eyes <= 0 && slim <= 0) return;
  const src = d.slice(), fw = dist(p[FACE.cheekL]!, p[FACE.cheekR]!), center = p[FACE.nose]!;
  const eyeC = [avg(p, FACE.eyeL), avg(p, FACE.eyeR)], er = dist(p[FACE.eyeOutR]!, p[FACE.eyeInR]!) * 1.1;
  const jaw = FACE.jaw.map((i) => p[i]!), jr = fw * .22;
  let x0 = w, y0 = h, x1 = 0, y1 = 0; for (const i of FACE.oval) { const [x, y] = p[i]!; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const pad = fw * .1; x0 = Math.max(0, Math.floor(x0 - pad)); y0 = Math.max(0, Math.floor(y0 - pad)); x1 = Math.min(w - 1, Math.ceil(x1 + pad)); y1 = Math.min(h - 1, Math.ceil(y1 + pad));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    let sx = x, sy = y;
    for (const c of eyeC) { const dx = x - c[0], dy = y - c[1], r2 = (dx * dx + dy * dy) / (er * er); if (r2 < 1) { const k = 1 - eyes * .28 * (1 - r2); sx += dx * k - dx; sy += dy * k - dy; } }
    for (const j of jaw) { const dx = x - j[0], dy = y - j[1], r2 = (dx * dx + dy * dy) / (jr * jr); if (r2 < 1) { const k = slim * .14 * (1 - r2) ** 2; sx -= (center[0] - j[0]) * k; sy -= (center[1] - j[1]) * k * .3; } }
    if (sx === x && sy === y) continue;
    const fx = Math.min(w - 1.001, Math.max(0, sx)), fy = Math.min(h - 1.001, Math.max(0, sy)), ix = fx | 0, iy = fy | 0, ax = fx - ix, ay = fy - iy, o = (y * w + x) * 4;
    for (let ch = 0; ch < 3; ch++) {
      const g = (xx: number, yy: number) => src[(yy * w + xx) * 4 + ch]!;
      d[o + ch] = (g(ix, iy) * (1 - ax) + g(ix + 1, iy) * ax) * (1 - ay) + (g(ix, iy + 1) * (1 - ax) + g(ix + 1, iy + 1) * ax) * ay;
    }
  }
}
