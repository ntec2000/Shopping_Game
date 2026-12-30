/**
 * 역대 당첨 번호 분석 (재미용 통계). 순수 함수라 테스트하기 쉽다.
 * 홀짝·합계·구간·연속 번호·끝수·궁합수(같이 자주 나온 번호)·내 번호 역대 등수.
 */
import { MAX } from './lotto.ts';
import type { DrawRow } from './stats.ts';

const mains = (r: DrawRow) => r.slice(2, 8) as number[];
const inc = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);

/** 생성한 번호 조합의 단순 구성 정보. 당첨 가능성 예측이 아니다. */
export function lineSummary(nums: readonly number[]): { sum: number; odd: number; even: number; low: number; high: number; consecutive: number } {
  const odd = nums.filter((n) => n % 2 !== 0).length, low = nums.filter((n) => n <= 22).length;
  return { sum: nums.reduce((total, n) => total + n, 0), odd, even: nums.length - odd, low, high: nums.length - low, consecutive: nums.filter((n) => nums.includes(n + 1)).length };
}

/** 번호 조합을 복사할 때 누구나 읽기 쉬운 형식으로 만든다. */
export function formatLine(nums: readonly number[]): string { return nums.join(', '); }

/** 회차 번호 접두어로 최근 기록을 찾는다. */
export function searchRounds(rows: readonly DrawRow[], query: string, limit = 30): DrawRow[] {
  const text = query.trim();
  if (text && !/^\d+$/.test(text)) return [];
  return [...rows].sort((a, b) => b[0] - a[0]).filter((row) => !text || String(row[0]).startsWith(text)).slice(0, limit);
}

/** 직접 입력한 번호는 숫자 6개가 모두 유효하고 서로 달라야 한다. */
export function parseHistoryLine(input: string): number[] | null {
  const text = input.trim();
  if (!text || !/^[\d\s,]+$/.test(text)) return null;
  const parts = text.split(/[\s,]+/).filter(Boolean);
  const nums = parts.map(Number);
  if (nums.length !== 6 || nums.some((n) => !Number.isInteger(n) || n < 1 || n > MAX) || new Set(nums).size !== 6) return null;
  return nums.sort((a, b) => a - b);
}

export interface Analysis {
  total: number;
  oddEven: [string, number][];   // '홀3:짝3' → 횟수
  sums: [string, number][];       // 합계 구간
  sections: number[];             // 1-10, 11-20, 21-30, 31-40, 41-45 나온 수
  consecutive: number;            // 연속 번호가 한 쌍 이상 있던 회차 비율 (0~1)
  endings: number[];              // 끝수 0~9 나온 수
  avgSum: number;
}

export function analyze(rows: readonly DrawRow[]): Analysis {
  const oe = new Map<string, number>(), sums = new Map<string, number>();
  const sections = [0, 0, 0, 0, 0], endings = new Array<number>(10).fill(0);
  let consec = 0, sumAll = 0;
  const SUMS: [number, number][] = [[21, 99], [100, 124], [125, 149], [150, 174], [175, 255]];
  for (const r of rows) {
    const m = mains(r), odd = m.filter((n) => n % 2).length, sum = m.reduce((a, b) => a + b, 0);
    inc(oe, `홀${odd}:짝${6 - odd}`); sumAll += sum;
    const b = SUMS.find(([lo, hi]) => sum >= lo && sum <= hi)!; inc(sums, b[1] > 200 ? `${b[0]} 이상` : b[0] < 30 ? `${b[1]} 이하` : `${b[0]}~${b[1]}`);
    for (const n of m) { sections[Math.min(4, Math.floor((n - 1) / 10))]!++; endings[n % 10]!++; }
    const s = [...m].sort((a, c) => a - c); if (s.some((n, i) => i && n - s[i - 1]! === 1)) consec++;
  }
  const order = (m: Map<string, number>, keys: string[]) => keys.filter((k) => m.has(k)).map((k) => [k, m.get(k)!] as [string, number]);
  return {
    total: rows.length,
    oddEven: order(oe, [0, 1, 2, 3, 4, 5, 6].map((o) => `홀${o}:짝${6 - o}`)),
    sums: order(sums, ['99 이하', '100~124', '125~149', '150~174', '175 이상']),
    sections, endings, consecutive: rows.length ? consec / rows.length : 0, avgSum: rows.length ? Math.round(sumAll / rows.length) : 0,
  };
}

/** 궁합수: n과 같은 회차에 자주 나온 번호 k개 */
export function companions(rows: readonly DrawRow[], n: number, k = 5): [number, number][] {
  const c = new Array<number>(MAX + 1).fill(0);
  for (const r of rows) { const m = mains(r); if (m.includes(n)) for (const x of m) if (x !== n) c[x]!++; }
  return Array.from({ length: MAX }, (_, i) => [i + 1, c[i + 1]!] as [number, number]).filter(([x]) => x !== n).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, k);
}

/** 내 번호가 역대 회차에서 몇 등이었는지 (3등 이상만 셈) */
export function historyHits(rows: readonly DrawRow[], line: readonly number[]): { rank: number; round: number }[] {
  const out: { rank: number; round: number }[] = [];
  for (const r of rows) {
    const m = mains(r), hit = line.filter((n) => m.includes(n)).length;
    const rank = hit === 6 ? 1 : hit === 5 ? (line.includes(r[8]) ? 2 : 3) : hit === 4 ? 4 : hit === 3 ? 5 : 0;
    if (rank) out.push({ rank, round: r[0] });
  }
  return out.sort((a, b) => a.rank - b.rank || b.round - a.round);
}

/** 저장한 뒤 처음 열린 추첨. 토요일 판매 마감(20시)을 넘겨 저장했으면 다음 회차와 맞춘다. 아직이면 null.
 *  추첨은 이레마다 있으므로, 이레보다 뒤의 회차가 나오면 그 앞 회차의 기록이 빠진 것이다. 엉뚱한 회차와 맞추지 않고 null */
const WEEK = 7 * 86_400_000;
const closeAt = (r: DrawRow) => Date.parse(`${r[1]}T20:00:00+09:00`);
export function drawAfter(rows: readonly DrawRow[], savedAt: string): DrawRow | null {
  const t = Date.parse(savedAt);
  const first = rows.reduce<DrawRow | null>((m, r) => (closeAt(r) > t && (!m || closeAt(r) < closeAt(m)) ? r : m), null);
  return first && closeAt(first) - t <= WEEK ? first : null;
}
/** 저장한 뒤 추첨이 한 번은 지났는데 그 회차의 기록이 없는가 */
export const drawMissing = (rows: readonly DrawRow[], savedAt: string, now = Date.now()) => now - Date.parse(savedAt) > WEEK && !drawAfter(rows, savedAt);

/** 연속 번호가 limit쌍보다 많은지 */
export const tooConsecutive = (l: readonly number[], limit: number) => { const s = [...l].sort((a, b) => a - b); return s.filter((n, i) => i && n - s[i - 1]! === 1).length > limit; };

/** 같은 회차에 함께 나온 k개 묶음(짝=2, 3짝=3) 상위 목록 */
export function combos(rows: readonly DrawRow[], k: 2 | 3, top = 8): [number[], number][] {
  const m = new Map<string, number>();
  for (const r of rows) { const s = (r.slice(2, 8) as number[]).slice().sort((a, b) => a - b);
    for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) {
      if (k === 2) { const key = `${s[a]}-${s[b]}`; m.set(key, (m.get(key) ?? 0) + 1); continue; }
      for (let c = b + 1; c < 6; c++) { const key = `${s[a]}-${s[b]}-${s[c]}`; m.set(key, (m.get(key) ?? 0) + 1); } } }
  return [...m].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).slice(0, top).map(([key, n]) => [key.split('-').map(Number), n]);
}

/** 번호 하나의 기록: 나온 횟수, 마지막 회차, 쉰 회차 수, 보너스로 나온 횟수 */
export function numberInfo(rows: readonly DrawRow[], n: number): { count: number; last: number; gap: number; bonus: number } {
  let count = 0, last = 0, bonus = 0, latest = 0;
  for (const r of rows) { latest = Math.max(latest, r[0]); if ((r.slice(2, 8) as number[]).includes(n)) { count++; last = Math.max(last, r[0]); } if (r[8] === n) bonus++; }
  return { count, last, gap: last ? latest - last : rows.length, bonus };
}
