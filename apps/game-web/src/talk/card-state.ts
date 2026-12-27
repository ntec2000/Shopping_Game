/** 친구에게 보낼 축하 카드를 예약했거나 이미 보냈는지. 기념일 화면이 줄마다 보여 준다 */
import { CARD } from './app/anniv.ts';
import { others, type MatrixClient, type Room } from './matrix.ts';

const DAY = 86_400_000;
export interface CardState { kind: 'booked' | 'sent'; at: number }
const dmWith = (rooms: Iterable<Room>, me: string, user: string) => new Set([...rooms].filter((r) => { const o = others(r, me); return !r.title && o.length === 1 && o[0] === user; }).map((r) => r.id));
/** 예약은 그날 앞뒤 사흘 안의 것만, 보낸 것은 최근 7일 안의 것만 센다. 다른 때 보낸 카드를 이번 생일 카드로 잘못 보지 않게 */
export function cardState(c: Pick<MatrixClient, 'rooms' | 'session'>, user: string, day: number, booked: readonly { room: string; at: number; content: Record<string, unknown> }[], now = Date.now()): CardState | null {
  const me = c.session.userId, ids = dmWith(c.rooms.values(), me, user);
  const b = booked.find((q) => ids.has(q.room) && CARD in q.content && Math.abs(q.at - day) <= 3 * DAY); if (b) return { kind: 'booked', at: b.at };
  if (day - now > 7 * DAY) return null;
  for (const id of ids) for (const m of [...c.rooms.get(id)!.msgs].reverse()) if (m.sender === me && !m.deleted && m.content && CARD in m.content && now - m.ts <= 7 * DAY) return { kind: 'sent', at: m.ts };
  return null;
}
