/** 나를 닮은 아바타(화면 없음): 얼굴 점 478개에서 비율과 색만 뽑아 아바타 값으로 바꾼다. 사진과 잰 값은 남기지 않는다.
 *  성별·나이는 추측하지 않는다(머리 모양·수염·안경은 사람이 고른다) */
export type Pt = readonly [number, number];
export interface Shape { faceW: number; eye: number; gap: number; mouth: number }
export const PLAIN: Shape = { faceW: 1, eye: 1, gap: 1, mouth: 1 };
const d = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const clamp = (v: number, lo: number, hi: number) => Math.round(Math.min(hi, Math.max(lo, v)) * 100) / 100;
/** 보통 얼굴의 비율로 나눠 1 근처 값으로. 점 번호는 MediaPipe 얼굴 그물 */
export function shapeOf(p: readonly Pt[]): Shape {
  const w = d(p[234]!, p[454]!), h = d(p[10]!, p[152]!), eyeW = (d(p[33]!, p[133]!) + d(p[362]!, p[263]!)) / 2;
  return { faceW: clamp(w / h / 0.8, .85, 1.15), eye: clamp(eyeW / w / 0.2, .7, 1.4), gap: clamp(d(p[133]!, p[362]!) / w / 0.27, .85, 1.15), mouth: clamp(d(p[61]!, p[291]!) / w / 0.38, .7, 1.3) };
}
export type Rgb = readonly [number, number, number];
const hex = (h: string): Rgb => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
/** 가장 가까운 색의 순서 */
export const nearest = (c: Rgb, list: readonly string[]) => list.map((x, i) => { const [r, g, b] = hex(x); return [(r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2, i] as const; }).sort((a, b) => a[0] - b[0])[0]![1];
/** 색을 볼 자리: 두 볼과 이마 위(머리카락) */
export const spots = (p: readonly Pt[]) => { const h = d(p[10]!, p[152]!); return { cheeks: [p[50]!, p[280]!], hair: [p[10]![0], p[10]![1] - h * 0.12] as Pt }; };
