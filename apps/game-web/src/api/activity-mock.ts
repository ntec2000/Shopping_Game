/** 개발용 활동 포인트. 활동마다 하루 한 번 30P, 모두 더해 하루 300P까지 */
import { ACTS } from '../talk/earn-data.ts';
export function activityMock(method: string, body: Record<string, unknown>, o: { day: string; points: () => number; has: (key: string) => boolean; credit: (a: number, why: string, key: string) => number }): unknown {
  const key = (a: string) => `activity:${o.day}:${a}`;
  if (method === 'GET') return { rows: Object.keys(ACTS).map((id) => ({ id, points: 30, done: o.has(key(id)) })) };
  const act = String(body.act); if (!Object.hasOwn(ACTS, act)) throw { status: 422, code: 'INVALID_REQUEST', message: '없는 활동이에요' };
  return { credited: o.credit(30, `활동: ${ACTS[act as keyof typeof ACTS][0]}`, key(act)), balance: o.points() };
}
