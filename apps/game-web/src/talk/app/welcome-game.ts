/** 웰컴 게임의 규칙만. 화면은 ui/welcome-game.ts */
type Rnd = () => number;
export const SIDE = 4;
export function shuffle<T>(list: readonly T[], rnd: Rnd = Math.random): T[] { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; }
export const next = (a: number, b: number) => Math.abs(a % SIDE - b % SIDE) + Math.abs(Math.floor(a / SIDE) - Math.floor(b / SIDE)) === 1;
/** 모든 칸을 한 번씩 지나는 길 하나. 4×4라 되돌아가며 찾아도 금방이다 */
export function makePath(rnd: Rnd = Math.random): number[] {
  const cells = Array.from({ length: SIDE * SIDE }, (_, i) => i);
  const walk = (p: number[]): number[] | null => { if (p.length === cells.length) return p; for (const c of shuffle(cells.filter((x) => next(p[p.length - 1]!, x) && !p.includes(x)), rnd)) { const r = walk([...p, c]); if (r) return r; } return null; };
  return walk([0])!; // 구석에서 시작하면 답이 늘 있다
}
/** 숫자가 놓이는 칸: 길의 처음, 가운데 셋, 끝 */
export const dotsOf = (path: readonly number[]) => new Map([0, 4, 8, 12, 15].map((at, i) => [path[at]!, i + 1]));
/** 칸을 누른 뒤의 길. 지나온 칸을 누르면 거기까지 되돌아가고, 갈 수 없는 칸이면 null */
export function draw(line: readonly number[], cell: number, dots: ReadonlyMap<number, number>): number[] | null {
  const at = line.indexOf(cell); if (at >= 0) return line.slice(0, at + 1);
  if (!next(line[line.length - 1]!, cell)) return null;
  const n = dots.get(cell), seen = line.filter((c) => dots.has(c)).length;
  return n !== undefined && (n !== seen + 1 || n === dots.size && line.length !== SIDE * SIDE - 1) ? null : [...line, cell];
}
/** 힌트: 답과 같은 데까지만 남기고 한 칸 더 그린다 */
export function hintLine(line: readonly number[], path: readonly number[]): number[] { let i = 0; while (i < line.length && line[i] === path[i]) i++; return path.slice(0, Math.min(i + 1, path.length)); }
