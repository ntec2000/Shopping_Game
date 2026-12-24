/** 내 활동 포인트 계산: 서버가 준 날짜·묶음별 합계를 일·주·월 막대로 묶고 지난달과 비교한다. 화면 없는 순수 함수 */
export const GROUPS = ['talk', 'post', 'game', 'video', 'daily', 'etc'] as const;
export type Group = typeof GROUPS[number];
export type Unit = 'day' | 'week' | 'month';
export interface Earned { today: string; from: string; rows: { date: string; group: string; points: number }[]; months: { month: string; plus: number; minus: number }[] }
export interface Bucket { from: string; to: string; total: number; by: number[] }

const DAY = 86_400_000, ms = (d: string) => Date.parse(`${d}T00:00:00Z`), iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const COUNT = { day: 14, week: 8, month: 6 };
/** 그 달의 첫날에서 n달 옮긴 첫날 */
const month1 = (d: string, n: number) => iso(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1 + n, 1));

/** 오래된 것부터. 주는 월요일에 시작하고, 마지막 칸은 오늘까지 */
export function buckets(e: Earned, unit: Unit): Bucket[] {
  const t = ms(e.today), monday = t - (new Date(t).getUTCDay() + 6) % 7 * DAY;
  const starts = Array.from({ length: COUNT[unit] }, (_, i) => { const back = COUNT[unit] - 1 - i; return unit === 'day' ? iso(t - back * DAY) : unit === 'week' ? iso(monday - back * 7 * DAY) : month1(e.today, -back); });
  const out = starts.map((from, i): Bucket => ({ from, to: i + 1 < starts.length ? iso(ms(starts[i + 1]!) - DAY) : e.today, total: 0, by: GROUPS.map(() => 0) }));
  for (const r of e.rows) {
    const b = out.find((x) => r.date >= x.from && r.date <= x.to); if (!b || !(r.points > 0)) continue;
    b.total += r.points; const g = GROUPS.indexOf(r.group as Group); b.by[g < 0 ? GROUPS.length - 1 : g]! += r.points;
  }
  return out;
}

/** 이번 달과 지난달. same은 지난달의 같은 날까지(지난달이 짧으면 그 달 끝까지)라서 달 중간에도 공평하게 견준다 */
export function compare(e: Earned): { now: number; same: number; last: number } {
  const first = month1(e.today, 0), prev = month1(e.today, -1), end = iso(Math.min(ms(first) - DAY, ms(prev) + ms(e.today) - ms(first)));
  let now = 0, same = 0, last = 0;
  for (const r of e.rows) if (r.date >= first && r.date <= e.today) now += r.points; else if (r.date >= prev && r.date < first) { last += r.points; if (r.date <= end) same += r.points; }
  return { now, same, last };
}
