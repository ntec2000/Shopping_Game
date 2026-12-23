/** 나를 닮은 아바타(화면 없음): 얼굴 점 478개에서 비율과 색만 뽑아 아바타 값으로 바꾼다. 사진과 잰 값은 남기지 않는다.
 *  성별·나이는 추측하지 않는다(머리 모양·수염·안경은 사람이 고른다) */
export type Pt = readonly [number, number];
const d = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** 얼굴에서 잰 비율. 눈 두 개를 잇는 선을 눕혀 놓고 재므로 고개를 기울여도 같다 */
export function ratios(raw: readonly Pt[]) {
  const [ax, ay] = raw[33]!, [bx, by] = raw[263]!, t = Math.atan2(by - ay, bx - ax), c = Math.cos(t), s = Math.sin(t), p = raw.map(([x, y]): Pt => [x * c + y * s, y * c - x * s]);
  const w = d(p[234]!, p[454]!), tall = d(p[10]!, p[152]!), y = (...i: number[]) => i.reduce((n, k) => n + p[k]![1], 0) / i.length, eye = y(33, 133, 362, 263), mouth = y(61, 291), one = (y(133, 362) - y(33, 263));
  return { faceW: w / tall, jaw: d(p[172]!, p[397]!) / w, chin: (p[152]![1] - mouth) / tall, eyeW: (d(p[33]!, p[133]!) + d(p[362]!, p[263]!)) / 2 / w, eyeH: (d(p[159]!, p[145]!) + d(p[386]!, p[374]!)) / (d(p[33]!, p[133]!) + d(p[362]!, p[263]!)), gap: d(p[133]!, p[362]!) / w, tilt: one / w, browY: (eye - y(105, 334)) / tall, noseW: d(p[129]!, p[358]!) / w, noseH: (y(2) - eye) / tall, mouthW: d(p[61]!, p[291]!) / w, mouthY: (mouth - y(2)) / tall };
}
export type Ratio = keyof ReturnType<typeof ratios>;
/** [보통 얼굴의 값, 눈에 띄게 다른 차이]. 보통 값은 MediaPipe 기준 얼굴(canonical_face_model, Apache-2.0)에서 쟀고, 셀카는 웃는 얼굴이 많아 코 너비·입·턱은 살짝 웃는 쪽으로 옮겼다 */
export const USUAL: Record<Ratio, readonly [number, number]> = { faceW: [0.868, 0.121], jaw: [0.775, 0.070], chin: [0.305, 0.046], eyeW: [0.18, 0.027], eyeH: [0.259, 0.091], gap: [0.242, 0.034], tilt: [0.005, 0.030], browY: [0.141, 0.035], noseW: [0.27, 0.042], noseH: [0.267, 0.043], mouthW: [0.37, 0.058], mouthY: [0.11, 0.032] };
/** 셀카의 비율을 아바타 얼굴 막대(-1~1)로. 많이 다를수록 천천히 움직여 우스꽝스러운 얼굴이 되지 않게 한다 */
export function shapeOf(p: readonly Pt[]): Record<Ratio, number> {
  const r = ratios(p), o = {} as Record<Ratio, number>; for (const k of Object.keys(USUAL) as Ratio[]) { const [mid, far] = USUAL[k]; const z = (r[k] - mid) / far; o[k] = Math.round(Math.max(-1, Math.min(1, z / (1 + Math.abs(z) * .8))) * 20) / 20 || 0; } return o;
}
export type Rgb = readonly [number, number, number];
const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
/** 가장 가까운 색의 순서 */
export const nearest = (c: Rgb, list: readonly string[]) => list.map((x, i) => { const [r, g, b] = hex(x); return [(r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2, i] as const; }).sort((a, b) => a[0] - b[0])[0]![1];
/** 색을 볼 자리: 두 볼과 이마 위(머리카락) */
export const spots = (p: readonly Pt[]) => { const h = d(p[10]!, p[152]!); return { cheeks: [p[50]!, p[280]!], hair: [p[10]![0], p[10]![1] - h * 0.12] as Pt }; };
