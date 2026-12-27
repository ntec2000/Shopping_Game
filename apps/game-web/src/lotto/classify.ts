/**
 * 역대 당첨 번호 분류 (재미용 통계). 회차마다 모양(홀짝·고저·합계·번호대·연속·이월·끝수)을 붙이고
 * 같은 모양끼리 묶어 센다. 순수 함수라 테스트하기 쉽다.
 */
import type { DrawRow } from './stats.ts';

export interface DrawFeat {
  round: number; date: string; year: string; nums: number[]; bonus: number;
  odd: number;        // 홀수 개수
  high: number;       // 23 이상(고) 개수
  sum: number; sumBand: string;
  bands: string;      // 번호대 모양: 10단위 5구간 개수를 큰 순서로 (예 2-2-1-1-0)
  consec: number;     // 연속 번호 쌍 수
  carry: number;      // 바로 앞 회차와 겹친 번호 수 (이월수)
  sameEnd: number;    // 끝수가 같은 번호가 가장 많이 모인 개수
}

export const SUM_BANDS: [number, number, string][] = [[21, 99, '99 이하'], [100, 124, '100~124'], [125, 149, '125~149'], [150, 174, '150~174'], [175, 255, '175 이상']];
export const sumBand = (s: number) => SUM_BANDS.find(([lo, hi]) => s >= lo && s <= hi)?.[2] ?? '175 이상';
export const bandShape = (nums: readonly number[]) => {
  const c = [0, 0, 0, 0, 0]; for (const n of nums) c[Math.min(4, Math.floor((n - 1) / 10))]!++;
  return c.sort((a, b) => b - a).join('-');
};
export const consecPairs = (nums: readonly number[]) => { const s = [...nums].sort((a, b) => a - b); return s.filter((n, i) => i > 0 && n - s[i - 1]! === 1).length; };
export const maxSameEnd = (nums: readonly number[]) => { const c = new Array<number>(10).fill(0); for (const n of nums) c[n % 10]!++; return Math.max(...c); };

/** 한 줄(6개)의 모양. prev = 바로 앞 회차 번호(이월수 셈) */
export function lineFeat(nums: readonly number[], prev?: readonly number[]): Omit<DrawFeat, 'round' | 'date' | 'year' | 'nums' | 'bonus'> {
  const sum = nums.reduce((a, b) => a + b, 0);
  return { odd: nums.filter((n) => n % 2).length, high: nums.filter((n) => n >= 23).length, sum, sumBand: sumBand(sum), bands: bandShape(nums),
    consec: consecPairs(nums), carry: prev ? nums.filter((n) => prev.includes(n)).length : 0, sameEnd: maxSameEnd(nums) };
}

/** 회차 순으로 정렬해 모양을 붙인다 */
export function features(rows: readonly DrawRow[]): DrawFeat[] {
  const sorted = [...rows].sort((a, b) => a[0] - b[0]);
  return sorted.map((r, i) => {
    const nums = (r.slice(2, 8) as number[]).slice().sort((a, b) => a - b), prev = i ? (sorted[i - 1]!.slice(2, 8) as number[]) : undefined;
    const contiguous = prev && sorted[i - 1]![0] === r[0] - 1; // 빠진 회차가 있으면 이월수는 셀 수 없음
    return { round: r[0], date: r[1], year: r[1] ? r[1].slice(0, 4) : '', nums, bonus: r[8], ...lineFeat(nums, contiguous ? prev : undefined) };
  });
}

/** 분류 기준 (화면 필터와 같은 순서) */
export type Key = 'year' | 'odd' | 'high' | 'sumBand' | 'bands' | 'consec' | 'carry' | 'sameEnd';
export const KEYS: [Key, string, (f: DrawFeat) => string][] = [
  ['year', '연도', (f) => f.year || '날짜 없음'],
  ['odd', '홀짝', (f) => `홀${f.odd}:짝${6 - f.odd}`],
  ['high', '고저 (23 이상)', (f) => `저${6 - f.high}:고${f.high}`],
  ['sumBand', '합계', (f) => f.sumBand],
  ['bands', '번호대 모양', (f) => f.bands],
  ['consec', '연속 번호', (f) => f.consec ? `${f.consec}쌍` : '없음'],
  ['carry', '이월수 (앞 회차와 겹침)', (f) => `${f.carry}개`],
  ['sameEnd', '같은 끝수', (f) => `최대 ${f.sameEnd}개`],
];
export const label = (k: Key) => KEYS.find((x) => x[0] === k)!;

/** 한 기준으로 묶어 센다: [값, 회차 수] 많은 순 (연도는 최신 순) */
export function groupBy(feats: readonly DrawFeat[], k: Key): [string, number][] {
  const fn = label(k)[2], m = new Map<string, number>();
  for (const f of feats) { const v = fn(f); m.set(v, (m.get(v) ?? 0) + 1); }
  return [...m].sort(k === 'year' ? (a, b) => (a[0] < b[0] ? 1 : -1) : (a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
}

/** 여러 조건을 모두 만족하는 회차 (값이 빈 조건은 무시) */
export function filterBy(feats: readonly DrawFeat[], where: Partial<Record<Key, string>>): DrawFeat[] {
  const cond = KEYS.filter(([k]) => where[k]);
  return feats.filter((f) => cond.every(([k, , fn]) => fn(f) === where[k]));
}
