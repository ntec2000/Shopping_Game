/**
 * 로또 역대 당첨 번호 통계와 "통계 조합" (재미용).
 * 추첨은 매번 독립이라 과거 통계로 당첨 확률이 올라가지 않는다 — 화면에도 그렇게 적는다.
 */
import { MAX, PICK, secureInt, type Rng } from './lotto.ts';

/** [회차, 날짜, n1..n6, 보너스] (서버 /v1/lotto/draws 와 같은 모양) */
export type DrawRow = [number, string, number, number, number, number, number, number, number];
export type Mode = 'hot' | 'cold' | 'mix';
export const MODES: Record<Mode, [string, string]> = {
  hot: ['자주 나온 번호', '역대·최근에 많이 나온 번호에 무게'], cold: ['오래 쉰 번호', '최근에 안 나온 번호에 무게'], mix: ['반반 섞기', '자주 나온 3개 + 오래 쉰 3개'],
};

export interface Stats { total: number; latest: number; count: number[]; recent: number[]; gap: number[]; recentN: number }
/** count: 역대 나온 횟수(보너스 제외), recent: 최근 N회 나온 횟수, gap: 마지막으로 나온 뒤 지난 회차 수 */
export function stats(rows: readonly DrawRow[], recentN = 20): Stats {
  const count = new Array<number>(MAX + 1).fill(0), recent = new Array<number>(MAX + 1).fill(0), last = new Array<number>(MAX + 1).fill(0);
  const sorted = [...rows].sort((a, b) => a[0] - b[0]);
  const latest = sorted.at(-1)?.[0] ?? 0;
  for (const r of sorted) for (const n of r.slice(2, 8) as number[]) { count[n]!++; last[n] = r[0]; if (r[0] > latest - recentN) recent[n]!++; }
  return { total: sorted.length, latest, count, recent, recentN, gap: last.map((l, n) => (n === 0 ? 0 : l ? latest - l : sorted.length)) };
}

export const top = (arr: readonly number[], k: number, desc = true) =>
  Array.from({ length: MAX }, (_, i) => i + 1).sort((a, b) => (desc ? arr[b]! - arr[a]! : arr[a]! - arr[b]!) || a - b).slice(0, k);

/** 무게를 둔 비복원 추출 (무게가 0이어도 아주 작은 확률은 남김) */
export function weightedPick(pool: readonly number[], weight: (n: number) => number, k: number, rng: Rng = secureInt): number[] {
  const left = [...pool], out: number[] = [];
  while (out.length < k && left.length) {
    const w = left.map((n) => Math.max(0.05, weight(n))), sum = w.reduce((a, b) => a + b, 0);
    let x = (rng(1_000_000) / 1_000_000) * sum, i = 0;
    while (i < left.length - 1 && (x -= w[i]!) > 0) i++;
    out.push(left.splice(i, 1)[0]!);
  }
  return out;
}

const hotW = (s: Stats) => (n: number) => s.count[n]! / Math.max(1, s.total) * 10 + s.recent[n]! * 3;
const coldW = (s: Stats) => (n: number) => s.gap[n]! + 1;
/** 홀짝이 한쪽으로 쏠리지 않고 합계가 보통 범위(100~175)인지 */
export const balanced = (l: readonly number[]) => { const odd = l.filter((n) => n % 2).length, sum = l.reduce((a, b) => a + b, 0); return odd >= 2 && odd <= 4 && sum >= 100 && sum <= 175; };

export function statLine(s: Stats, mode: Mode, opt: { fixed?: number[]; excluded?: number[]; balance?: boolean } = {}, rng: Rng = secureInt): number[] {
  const fixed = [...new Set(opt.fixed ?? [])].slice(0, 5), ex = new Set(opt.excluded ?? []);
  const pool = Array.from({ length: MAX }, (_, i) => i + 1).filter((n) => !ex.has(n) && !fixed.includes(n));
  if (pool.length < PICK - fixed.length) throw new Error('제외한 번호가 너무 많아요');
  for (let tries = 0; ; tries++) {
    const need = PICK - fixed.length;
    let pick: number[];
    if (mode === 'mix') { const a = weightedPick(pool, hotW(s), Math.ceil(need / 2), rng); pick = [...a, ...weightedPick(pool.filter((n) => !a.includes(n)), coldW(s), need - a.length, rng)]; }
    else pick = weightedPick(pool, mode === 'hot' ? hotW(s) : coldW(s), need, rng);
    const line = [...fixed, ...pick].sort((a, b) => a - b);
    if (!opt.balance || balanced(line) || tries >= 60) return line;
  }
}

/** 개발용 예시 데이터 (실제 당첨 번호 아님, 화면에 "예시"로 표시) */
export function sampleRows(n = 120, rng: Rng = secureInt): DrawRow[] {
  return Array.from({ length: n }, (_, i) => {
    const pool = Array.from({ length: MAX }, (_, j) => j + 1), take = () => pool.splice(rng(pool.length), 1)[0]!;
    const m = Array.from({ length: 6 }, take).sort((a, b) => a - b);
    return [i + 1, '', ...m, take()] as DrawRow;
  });
}
