import type { Pt } from '../app/look-alike.ts';
const d = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export function ratios(q: readonly Pt[]) {
  const r = Math.atan2(q[263]![1] - q[33]![1], q[263]![0] - q[33]![0]), c = Math.cos(-r), s = Math.sin(-r), p = q.map(([x, y]) => [x * c - y * s, x * s + y * c] as Pt), w = d(p[234]!, p[454]!), h = d(p[10]!, p[152]!), y = (a: number, b: number) => (p[b]![1] - p[a]![1]) / h, ew = (d(p[33]!, p[133]!) + d(p[362]!, p[263]!)) / 2;
  return { faceW: w / h, chinW: d(p[172]!, p[397]!) / w, chinH: y(17, 152), eyeS: ew / w, eyeH: (d(p[159]!, p[145]!) + d(p[386]!, p[374]!)) / 2 / ew, gap: d(p[133]!, p[362]!) / w, tilt: (p[133]![1] - p[33]![1] + p[362]![1] - p[263]![1]) / 2 / ew, noseW: d(p[129]!, p[358]!) / w, noseH: y(168, 2), mouthW: d(p[61]!, p[291]!) / w, lips: y(0, 17), mouthY: y(2, 0), browY: (y(105, 159) + y(334, 386)) / 2 };
}
