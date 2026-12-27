/** 개발용 활동 포인트. 활동마다 정한 값을 하루 한 번, 모두 더해 하루 300P까지 */
import { ACTS } from '../talk/earn-data.ts';
import { mondayOf } from '../extras/extras.ts';
import type { BoardRankView } from './types.ts';
/** 활동 하나의 값 (서버 Config actPoints와 같음) */
const POINTS: Record<string, number> = { talk: 3, post: 10, comment: 3, answer: 5, market: 10, work: 5, news: 2, ai: 2, card: 2, money: 3, pet: 3, friend: 10, game: 5 };
export function activityMock(method: string, body: Record<string, unknown>, o: { day: string; points: () => number; has: (key: string) => boolean; credit: (a: number, why: string, key: string) => number }): unknown {
  const key = (a: string) => `activity:${o.day}:${a}`;
  if (method === 'GET') return { rows: Object.keys(ACTS).map((id) => ({ id, points: POINTS[id], done: o.has(key(id)) })) };
  const act = String(body.act); if (!Object.hasOwn(ACTS, act)) throw { status: 422, code: 'INVALID_REQUEST', message: '없는 활동이에요' };
  return { credited: o.credit(POINTS[act], `활동: ${ACTS[act as keyof typeof ACTS][0]}`, key(act)), balance: o.points() };
}
/** 개발용 커뮤니티 순위. 이웃은 예시 */
export function boardRankMock(period: string | undefined, day: string): BoardRankView {
  const p = period === 'day' || period === 'month' ? period : 'week', x = { day: 1, week: 4, month: 13 }[p];
  const rows = [['봄날', 9, 21], ['까까 회원 7C1E', 6, 18], ['민수네', 11, 14], ['골목대장', 4, 14], ['별밤', 3, 9], ['까까 회원 03AF', 2, 7], ['하늘', 1, 4], ['까까 회원 B52D', 0, 2]] as const;
  const top = rows.map(([name, level, s]) => ({ rank: 1 + rows.filter((r) => r[2] > s).length, name, level, score: s * x, me: name === '별밤' })), me = top.find((r) => r.me)!;
  return { period: p, since: p === 'month' ? `${day.slice(0, 8)}01` : p === 'day' ? day : mondayOf(day), score: { post: 2, media: 3, blog: 5, comment: 1 }, top, me: { score: me.score, rank: me.rank, level: me.level } };
}
