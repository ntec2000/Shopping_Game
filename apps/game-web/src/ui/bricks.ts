/** 메이슨리(벽돌 배치) 셈: 사진을 가장 짧은 줄에 차례로 놓는다. 화면 없이 시험할 수 있게 셈만 둔다 */
export interface Brick { x: number; y: number; w: number; h: number }
/** 세로÷가로. 아주 길거나 납작한 사진은 이 안으로 자른다 */
const LOW = .6, HIGH = 1.8;
export function bricks(ratios: readonly number[], width: number, cols: number, gap: number): { at: Brick[]; height: number } {
  const w = (width - gap * (cols - 1)) / cols, ends = Array.from({ length: cols }, () => 0);
  const at = ratios.map((r) => { const k = ends.indexOf(Math.min(...ends)), h = w * Math.min(HIGH, Math.max(LOW, r > 0 ? r : 1)), b = { x: k * (w + gap), y: ends[k]!, w, h }; ends[k] = b.y + h + gap; return b; });
  return { at, height: Math.max(0, Math.max(...ends) - gap) };
}
/** 비포애프터: 손가락이 있는 자리를 0~100으로 */
export const slidePct = (x: number, left: number, width: number) => width > 0 ? Math.round(Math.min(100, Math.max(0, (x - left) / width * 100))) : 50;
