/** 그림 크게 보기 셈: 가운데를 0으로 본 자리(x, y)와 배율(s) */
export interface Spot { s: number; x: number; y: number }
export const MAX = 6;
/** 두 손가락 가운데가 a에서 b로 옮겨 가고 사이가 k배가 됐을 때. 손가락 밑의 그림이 손가락을 따라온다 */
export function pinch(v: Spot, a: { x: number; y: number }, b: { x: number; y: number }, k: number): Spot { const s = Math.min(MAX, Math.max(.7, v.s * k)), r = s / v.s; return { s, x: b.x - (a.x - v.x) * r, y: b.y - (a.y - v.y) * r }; }
/** 손을 뗀 뒤 제자리: 1배보다 작으면 1배로, 그림 가장자리가 화면 안쪽으로 들어오지 않게 */
export function fence(v: Spot, w: number, h: number, W: number, H: number): Spot { if (v.s <= 1) return { s: 1, x: 0, y: 0 }; const mx = Math.max(0, (w * v.s - W) / 2), my = Math.max(0, (h * v.s - H) / 2); return { s: v.s, x: Math.min(mx, Math.max(-mx, v.x)) || 0, y: Math.min(my, Math.max(-my, v.y)) || 0 }; }
