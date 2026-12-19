import { kindOf, stateOf, type MatrixClient, type Room } from './matrix.ts';
import { MOMENT, momentContent, momentFeed, momentToday } from './kit/world2.ts';
import { STORY } from './kit/feed.ts';
import { friendsOf, blockedOf } from './friends.ts';
import { object, mediaUrl, eventOf } from './world-wire.ts';
import type { TEvent } from './kit/event.ts';

export const storyOwner = (r: Room) => { const create = r.state.get('m.room.create|'); return typeof create?.content.creator === 'string' ? create.content.creator : create?.sender ?? ''; };
export const momentRooms = (c: MatrixClient) => [...c.rooms.values()].filter((r) => !r.encrypted && !r.invite && (kindOf(r) === 'story' || stateOf(r, 'm.room.create')[STORY] === true));
export function validMoment(e: TEvent) {
  const p = object(object(e.content)[MOMENT]);
  return !e.redacted && e.type === 'm.room.message' && e.content.msgtype === MOMENT && typeof e.event_id === 'string' && e.event_id.length <= 512 && Number.isSafeInteger(e.origin_server_ts) && e.origin_server_ts >= 0 && e.origin_server_ts <= 8.64e15 && mediaUrl(p.front) && mediaUrl(p.back) && Number.isSafeInteger(p.day) && p.day === Math.floor((e.origin_server_ts + 9 * 3600000) / 86400000) && typeof p.late === 'boolean' && e.origin_server_ts >= momentToday(e.origin_server_ts);
}
export function moments(c: MatrixClient, now = Date.now()) {
  const me = c.session.userId, friends = friendsOf(c).friends, blocked = new Set(blockedOf(c));
  const events = momentRooms(c).filter((r) => { const owner = storyOwner(r); return owner === me || !!friends[owner] && !blocked.has(owner); }).flatMap((r) => r.msgs.map(eventOf).filter((e) => e.sender === storyOwner(r) && e.origin_server_ts <= now && validMoment(e))).sort((a, b) => a.origin_server_ts - b.origin_server_ts || a.event_id.localeCompare(b.event_id));
  // 내가 올려야 친구 것이 보이는 것은 화면 규칙이며 서버의 읽기 권한 제한이 아니다.
  const result = momentFeed(events, me, now);
  return { ...result, events };
}
const posting = new Set<string>();
export async function postMoment(c: MatrixClient, r: Room, front: string, back: string, now = Date.now()) {
  const day = Math.floor((now + 9 * 3600000) / 86400000), key = `${c.session.userId}|${day}`;
  if (!momentRooms(c).includes(r) || storyOwner(r) !== c.session.userId || moments(c, now).posted || c.account.get(MOMENT)?.day === day || posting.has(key)) throw new Error('내 스토리에 하루 한 번만 올릴 수 있어요.');
  posting.add(key);
  try {
    const content = momentContent(front, back, now);
    await c.event(r.id, 'm.room.message', content, `moment.${day}`);
    await c.setAccount(MOMENT, { day });
  } finally { posting.delete(key); }
}
