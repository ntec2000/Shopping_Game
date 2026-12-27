/**
 * 전략 보드게임 공통 규칙 틀. boardgame.io(MIT)의 생각(상태는 순수 JSON, 수는 숫자 배열, playerView로 숨기기)만 따르고 코드는 직접 썼다.
 * 규칙은 화면과 떨어져 있고 같은 씨앗이면 늘 같은 판이 나온다. 서버(apps/api-php/src/BoardRules.php)가 같은 규칙으로 기보를 다시 두어 확인한다.
 */
export type Side = 0 | 1;
export type Move = number[];
/** win: -1 진행 중, 0·1 이긴 쪽, 2 비김 */
export interface Base { turn: Side; win: -1 | 0 | 1 | 2 }
export interface Rules<S extends Base> {
  id: string;
  setup(seed: number): S;
  moves(s: S): Move[];
  /** 새 상태를 돌려준다. 둘 수 있는 수인지는 부르는 쪽(play)이 확인한다 */
  apply(s: S, m: Move): S;
  score(s: S): [number, number];
  /** me에게 보이면 안 되는 것을 지운다. 컴퓨터도 이것만 보고 둔다 */
  hide(s: S, me: Side): S;
  /** 숨은 것을 있을 법한 값으로 채운다 */
  guess(s: S, rnd: () => number): S;
  /** p가 유리한 정도 0~1 */
  value(s: S, p: Side): number;
}
/** 씨앗 난수(MINSTD). 곱이 2^53을 넘지 않아 PHP와 결과가 같다 */
export function dice(seed: number) {
  let s = seed % 2147483647 || 1;
  return (n: number) => { s = (s * 48271) % 2147483647; return s % n; };
}
export function mix<T>(a: T[], next: (n: number) => number): T[] {
  for (let i = a.length - 1; i > 0; i--) { const j = next(i + 1); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a;
}
export const same = (a: Move, b: Move) => a.length === b.length && a.every((v, i) => v === b[i]);
/** 규칙에 맞을 때만 둔다 */
export function play<S extends Base>(r: Rules<S>, s: S, m: Move): S | null {
  return s.win === -1 && r.moves(s).some((x) => same(x, m)) ? r.apply(s, m) : null;
}
/** 기보를 처음부터 다시 둔다. 틀린 수가 있으면 null */
export function replay<S extends Base>(r: Rules<S>, seed: number, log: Move[]): S | null {
  let s: S | null = r.setup(seed);
  for (const m of log) { s = play(r, s, m); if (!s) return null; }
  return s;
}

/** 육각 판: 줄마다 칸 수만 주면 가운데로 맞춘다. x는 반 칸 단위 */
export interface Hex { n: number; x: number[]; y: number[]; nb: number[][]; dist(a: number, b: number): number }
export function hex(rows: number[]): Hex {
  const x: number[] = [], y: number[] = [];
  rows.forEach((w, r) => { for (let c = 0; c < w; c++) { x.push(2 * c - w + 1); y.push(r); } });
  const dist = (a: number, b: number) => { const dy = Math.abs(y[a]! - y[b]!); return dy + Math.max(0, (Math.abs(x[a]! - x[b]!) - dy) / 2); };
  return { n: x.length, x, y, dist, nb: x.map((_, a) => x.map((__, b) => b).filter((b) => b !== a && dist(a, b) === 1)) };
}
