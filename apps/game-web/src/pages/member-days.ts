/** 관리자 회원 상세의 계산: 최근 12주 활동 칸과 다음 계급까지. 화면 없는 순수 함수 */
import type { Earned } from '../stats/earned.ts';

const DAY = 86_400_000;
export interface Cell { date: string; points: number; level: 0 | 1 | 2 | 3 | 4 }
/** 오늘로 끝나는 84일(오래된 것부터). 진하기는 그 사람의 가장 많은 날을 넷으로 나눈 것 */
export function grid(e: Earned): { cells: Cell[]; active: number } {
  const sum = new Map<string, number>(); for (const r of e.rows) if (r.points > 0) sum.set(r.date, (sum.get(r.date) ?? 0) + r.points);
  const end = Date.parse(`${e.today}T00:00:00Z`), days = Array.from({ length: 84 }, (_, i) => new Date(end - (83 - i) * DAY).toISOString().slice(0, 10)), top = Math.max(1, ...days.map((d) => sum.get(d) ?? 0));
  const cells = days.map((date): Cell => { const points = sum.get(date) ?? 0; return { date, points, level: Math.ceil(points / top * 4) as Cell['level'] }; });
  return { cells, active: cells.filter((c) => c.points).length };
}
/** 지금 계급 안에서 얼마나 왔는지(0~1)와 남은 포인트. 대장이면 left는 null */
export function rankStep(r: { rank: number; earned: number; at: number[] }): { part: number; left: number | null } {
  const from = r.at[r.rank] ?? 0, to = r.at[r.rank + 1]; if (to === undefined) return { part: 1, left: null };
  return { part: Math.min(1, Math.max(0, (r.earned - from) / (to - from))), left: Math.max(0, to - r.earned) };
}
