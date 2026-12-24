/** 색연필 그림의 획: 도구마다 다르게 긋는다. 화면 없는 계산과 캔버스 그리기만 둔다. 모든 그림은 기기 안에서만 처리한다 */
export type PenTool = 'nib' | 'ball' | 'pencil' | 'brush' | 'mark' | 'mosaic' | 'erase';
export type P = readonly [number, number];
export interface Stroke { tool: PenTool; color: string; /** 1~100 */ size: number; pts: P[] }
export const PENS: readonly (readonly [PenTool, string])[] = [['nib', '만년필'], ['ball', '볼펜'], ['pencil', '색연필'], ['brush', '붓'], ['mark', '형광펜'], ['mosaic', '모자이크'], ['erase', '지우개']];
/** 도구마다 굵기의 몇 배로 긋는지 */
const WIDE: Record<PenTool, number> = { nib: 1, ball: .7, pencil: 1.2, brush: 2.6, mark: 3, mosaic: 4, erase: 3 };
/** 사진 크기가 달라도 같은 굵기로 보이게 짧은 변에 맞춘다 */
export const widthOf = (tool: PenTool, size: number, w: number, h: number) => Math.max(1, Math.min(w, h) / 500 * (1 + Math.max(1, Math.min(100, size)) * .24) * WIDE[tool]);
/** 만년필 마디 굵기: 천천히 그으면 굵고 빠르면 가늘다 */
export const nibWidth = (base: number, dist: number) => base * Math.max(.45, 1.25 - dist / (base * 9));

export interface Undo { done: Stroke[]; gone: Stroke[] }
export const addStroke = (u: Undo, s: Stroke): Undo => ({ done: [...u.done, s].slice(-300), gone: [] });
export const undo = (u: Undo): Undo => u.done.length ? { done: u.done.slice(0, -1), gone: [...u.gone, u.done.at(-1)!] } : u;
export const redo = (u: Undo): Undo => u.gone.length ? { done: [...u.done, u.gone.at(-1)!], gone: u.gone.slice(0, -1) } : u;

const path = (g: CanvasRenderingContext2D, pts: readonly P[]) => {
  g.beginPath(); g.moveTo(...pts[0]!); if (pts.length === 1) g.lineTo(pts[0]![0] + .1, pts[0]![1]);
  for (let i = 1; i < pts.length - 1; i++) g.quadraticCurveTo(...pts[i]!, (pts[i]![0] + pts[i + 1]![0]) / 2, (pts[i]![1] + pts[i + 1]![1]) / 2);
  if (pts.length > 1) g.lineTo(...pts.at(-1)!);
};
/** 색연필 결: 종이 알갱이처럼 군데군데 비는 무늬. 되돌리고 다시 그려도 같은 자리에 같은 결이 남는다 */
const grains = new Map<string, HTMLCanvasElement>();
function grain(color: string) {
  let c = grains.get(color); if (c) return c; c = document.createElement('canvas'); c.width = c.height = 96; const g = c.getContext('2d')!; let n = 7;
  g.fillStyle = color; for (let y = 0; y < 96; y += 1) for (let x = 0; x < 96; x += 1) { n = (n * 16807) % 2147483647; const a = n / 2147483647; if (a > .34) { g.globalAlpha = .35 + a * .6; g.fillRect(x, y, 1, 1); } }
  if (grains.size > 24) grains.clear(); grains.set(color, c); return c;
}
/** 획 하나를 긋는다. blur는 잘게 뭉갠 사진(모자이크용) */
export function ink(g: CanvasRenderingContext2D, s: Stroke, blur: () => HTMLCanvasElement) {
  if (!s.pts.length) return; const W = g.canvas.width, H = g.canvas.height, w = widthOf(s.tool, s.size, W, H);
  g.save(); g.lineCap = g.lineJoin = 'round'; g.lineWidth = w; g.strokeStyle = s.color;
  if (s.tool === 'nib') { let prev = w; for (let i = 1; i < s.pts.length; i++) { const a = s.pts[i - 1]!, b = s.pts[i]!; prev = prev * .7 + nibWidth(w, Math.hypot(b[0] - a[0], b[1] - a[1])) * .3; g.lineWidth = prev; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke(); } if (s.pts.length === 1) { path(g, s.pts); g.stroke(); } }
  else if (s.tool === 'pencil') { g.strokeStyle = g.createPattern(grain(s.color), 'repeat')!; path(g, s.pts); g.stroke(); g.globalAlpha = .5; g.lineWidth = w * .55; g.stroke(); }
  else if (s.tool === 'brush') { path(g, s.pts); for (const [k, a] of [[1, .16], [.72, .28], [.42, .55]] as const) { g.lineWidth = w * k; g.globalAlpha = a; g.stroke(); } }
  else if (s.tool === 'mark') { g.lineCap = 'butt'; g.globalAlpha = .42; path(g, s.pts); g.stroke(); }
  else if (s.tool === 'erase') { g.globalCompositeOperation = 'destination-out'; g.strokeStyle = 'black'; path(g, s.pts); g.stroke(); }
  else if (s.tool === 'mosaic') { g.strokeStyle = g.createPattern(blur(), 'no-repeat')!; path(g, s.pts); g.stroke(); }
  else { path(g, s.pts); g.stroke(); }
  g.restore();
}
