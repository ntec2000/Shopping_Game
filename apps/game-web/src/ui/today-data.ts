/** 오늘의 포인트 자료 모양. 서버 응답을 믿지 않고 다시 확인한다 */
export interface TodayRow { id: string; points: number; hot: boolean }
export interface Today { day: string; resetAt: number; rows: TodayRow[] }
export const kstDay = (t = Date.now()) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
const ID = /^(game:)?[a-z0-9][a-z0-9_-]{0,39}$/;
export function readToday(v: unknown): Today | null {
  const o = v as Partial<Today> | null;
  if (!o || typeof o.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.day) || !Number.isFinite(o.resetAt) || !Array.isArray(o.rows)) return null;
  const rows = o.rows.slice(0, 300).flatMap((r) => r && typeof r.id === 'string' && ID.test(r.id) && Number.isInteger(r.points) && r.points >= 0 && r.points <= 100_000 ? [{ id: r.id, points: r.points, hot: r.hot === true }] : []);
  return { day: o.day, resetAt: Number(o.resetAt), rows };
}
