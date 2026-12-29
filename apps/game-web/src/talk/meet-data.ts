/**
 * 1:1 대화의 만날 약속. 제안한 사람은 자기 방 일정 칸에 약속을, 받은 사람은 자기 칸에 같은 id로 답을 둔다.
 * 둘의 시각과 장소가 같을 때만 정해진 약속이므로, 답한 뒤에 한쪽이 몰래 바꿀 수 없다.
 */
import { ROOM_EVENT, validate } from './app/calendar.ts';
import { maskPii } from './app/safety.ts';
import { readMine, readTheirs, stateOfOrder } from './app/shop.ts';
import { kitError } from './kit/errors.ts';
import { others, sharedOf, type MatrixClient, type Msg, type Room } from './matrix.ts';
import { mayState } from './world-wire.ts';

export const MEET = 'com.kkakkabatalk.meet';
export interface Meet { id: string; title: string; start: number; place: string }
export type MeetState = 'wait' | 'yes' | 'no' | 'gone' | 'past';
const DAY = 86_400_000;
export const canMeet = (c: MatrixClient, r: Room) => others(r, c.session.userId).length === 1 && mayState(r, c.session.userId, ROOM_EVENT);
/** 방금 만든 방은 나, 권한, 상대가 나눠서 온다. 카드를 적을 수 있을 때까지 최대 8초 기다리고, 그래도 안 되면 들어간 방만 준다 */
export async function readyRoom(c: MatrixClient, id: string, tries = 80, gap = 100): Promise<Room | null> {
  const inside = () => { const r = c.rooms.get(id); return r?.members[c.session.userId]?.membership === 'join' ? r : null; };
  for (let i = 0; i < tries; i++) { const r = inside(); if (r && canMeet(c, r)) return r; await new Promise((ok) => setTimeout(ok, gap)); }
  return inside();
}

export function newMeet(x: Meet, now: number): Meet {
  if (!Number.isFinite(x.start) || x.start <= now || x.start > now + 365 * DAY) throw kitError('invalid', '지금부터 1년 안의 날짜와 시간을 골라 주세요.');
  const clean = (s: string) => maskPii(s.replace(/\s+/g, ' ').trim()).text, place = clean(x.place).slice(0, 80); if (!place) throw kitError('required', '만날 곳을 적어 주세요.');
  return { id: x.id, title: validate({ id: x.id, kind: 'meetup', start: x.start, title: clean(x.title) }).title, start: x.start, place };
}
export function readMeet(m: Msg): Meet | null {
  const v = m.deleted ? null : m.content?.[MEET] as Partial<Meet> | null | undefined;
  return v && typeof v.id === 'string' && v.id.length <= 100 && typeof v.title === 'string' && v.title.length <= 60 && typeof v.place === 'string' && v.place.length <= 80 && typeof v.start === 'number' && v.start > 0 && v.start < 8e15
    ? { id: v.id, title: v.title, start: v.start, place: v.place } : null;
}
const same = (a: Record<string, unknown>, b: { start?: unknown; place?: unknown }) => a.start === b.start && a.place === b.place;
export function meetState(r: Room, x: Meet, by: string, now: number): MeetState {
  const all = sharedOf(r, ROOM_EVENT).filter((e) => e.state_key === x.id), plan = all.find((e) => e.sender === by && e.content.meet === true)?.content, answer = all.find((e) => e.sender !== by)?.content;
  if (!plan || !same(plan, x)) return x.start < now ? 'past' : 'gone';
  if (answer?.meet === 'no') return 'no';
  if (x.start < now) return 'past';
  return answer?.meet === 'yes' && same(answer, plan) ? 'yes' : 'wait';
}
/** 달력과 알림에 넣을 일정인지. 약속은 둘 다 좋다고 한 것만, 가게 예약은 확정된 것만 */
export function settled(r: Room, e: ReturnType<typeof sharedOf>[number]): boolean {
  if ('order' in e.content) return e.content.order === 'book' && e.content.way !== 'delivery' && e.content.way !== 'gift' && stateOfOrder(readMine(e.content), readTheirs(sharedOf(r, ROOM_EVENT).find((a) => a.state_key === e.state_key && a.sender !== e.sender)?.content), Date.now()) === 'yes';
  if (!('meet' in e.content)) return true;
  return e.content.meet === true && sharedOf(r, ROOM_EVENT).some((a) => a.state_key === e.state_key && a.sender !== e.sender && a.content.meet === 'yes' && same(a.content, e.content));
}
/** 한 달 지난 내 약속과 답, 가게 예약과 견적. 한 방에 올릴 수 있는 수가 정해져 있어 새로 올릴 때 지운다 */
export const staleMeets = (r: Room, me: string, now: number) => sharedOf(r, ROOM_EVENT).filter((e) => e.sender === me && ('meet' in e.content || 'order' in e.content) && (Number(e.content.start) || e.origin_server_ts) < now - 30 * DAY).map((e) => e.state_key);
