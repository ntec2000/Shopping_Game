/** 이름 옆 표시 셈: 가장 가까운 디데이, 서버가 준 계급 읽기, 모임 직책. 화면과 저장은 friend-day.ts와 marks.ts */
import { RANKS } from '../ui/rank.ts';
import { nextMoment, type Anniv } from './app/anniv.ts';
import { daysTo, type DDay } from './ddays.ts';
import { isChat, isSpace, others, stateOf, type Room } from './matrix.ts';

export interface Near { left: number; title: string; birth: boolean }
export function nearest(born: { m: number; d: number } | undefined, days: readonly DDay[], mine: readonly Anniv[], now = Date.now()): Near | null {
  const two = (n: number) => String(n).padStart(2, '0'), all: Near[] = [];
  if (born) all.push({ left: daysTo({ k: 'birth', t: '', on: `--${two(born.m)}-${two(born.d)}`, r: true }, now), title: '생일', birth: true });
  for (const d of days) if (!d.me) all.push({ left: daysTo(d, now), title: d.t, birth: d.k === 'birth' });
  for (const a of mine) all.push({ left: nextMoment(a, now).left, title: a.title, birth: a.kind === 'birthday' });
  return all.filter((x) => x.left >= 0).sort((a, b) => a.left - b.left)[0] ?? null;
}
export const dText = (left: number) => left ? `D-${left}` : 'D-day';

export interface Mark { rank: number; admin?: boolean; shop?: 'owner' | 'staff' }
/** 남이 준 값이 아니라 서버 답이지만 모양은 확인한다 */
export function readMark(v: unknown): Mark | null {
  const o = v as Record<string, unknown> | null; if (!o || typeof o !== 'object' || !Number.isInteger(o.rank) || (o.rank as number) < 0 || (o.rank as number) >= RANKS.length) return null;
  return { rank: o.rank as number, ...(o.admin === true && { admin: true }), ...((o.shop === 'owner' || o.shop === 'staff') && { shop: o.shop }) };
}
/** 나와 함께 있는 모임과 단톡방에서 맡은 일. 1:1 대화방은 둘 다 방장이라 세지 않는다 */
export function clubRole(rooms: Iterable<Room>, id: string, mine: string): { lead: boolean; room: string } | null {
  let staff = '';
  for (const r of rooms) {
    if (r.invite || r.members[id]?.membership !== 'join' || !(isSpace(r) || isChat(r) && r.title && others(r, mine).length > 1)) continue;
    const p = Number((stateOf(r, 'm.room.power_levels').users as Record<string, unknown> | undefined)?.[id] ?? 0);
    if (p >= 100) return { lead: true, room: r.title }; if (p >= 50) staff ||= r.title || ' ';
  }
  return staff ? { lead: false, room: staff.trim() } : null;
}
