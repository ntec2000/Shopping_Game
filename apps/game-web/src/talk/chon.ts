/**
 * 1촌 신청과 수락. 서버 표 없이 톡 방으로 한다.
 * - 신청: 신청한 사람이 '1촌 신청' 방(kind chon)을 만들고 상대를 초대한다. 짧은 메시지는 방 주제(topic)에 둔다(초대 미리보기로 보인다).
 * - 수락: 받은 사람이 방에 들어오고, 상대 스토리를 내 1촌(SUBSCRIBE)에 그룹과 함께 넣는다. 신청한 쪽은 들어온 것을 보고 상대 스토리를 넣은 뒤 방을 나간다.
 * - 거절: 받은 사람이 초대를 거절한다. 신고·차단은 people.ts blockPerson을 쓴다.
 * - 신청받기 끄기: 내 계정 자료(chon_set)와 내 공개 스토리 상태(chon_open)에 둔다. 끄면 새 신청은 보내기 전에 막고, 와도 저절로 거절한다(기존 1촌은 그대로).
 * 하루 개수 제한은 두지 않는다(톡 서버의 요청 속도 한도만).
 */
import { kindOf, stateOf, KIND, type MatrixClient, type Room } from './matrix.ts';
import { storyAlias } from './kit/feed.ts';
import { SUBSCRIBE, subscribeRecord } from './app/blog.ts';
import { blockedOf } from './friends.ts';
import { KitError } from './kit/errors.ts';

/** 공개 스토리가 없는 1촌: 사람 번호 → { group } (프로필과 대화로 이어진다) */
export const CHON_PEOPLE = 'com.kkakkabatalk.chon_people';
export const CHON_SET = 'com.kkakkabatalk.chon_set', CHON_OPEN = 'com.kkakkabatalk.chon_open', MSG_MAX = 100;
const rec = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
export const isChonRoom = (r: Room) => kindOf(r) === 'chon';
const asker = (r: Room) => r.state.get('m.room.create|')?.sender ?? '';
export const chonOpen = (c: MatrixClient) => rec(c.account.get(CHON_SET)).open !== false;

export interface Ask { rid: string; who: string; name: string; avatar?: string; msg: string; ts: number }
/** 받은 신청: 아직 답하지 않은 초대 */
export function received(c: MatrixClient): Ask[] {
  const blocked = new Set(blockedOf(c));
  return [...c.rooms.values()].filter((r) => r.invite && isChonRoom(r) && asker(r) && !blocked.has(asker(r))).map((r) => {
    const who = asker(r), m = r.members[who];
    return { rid: r.id, who, name: m?.name || who.slice(1).split(':')[0]!, avatar: m?.avatar, msg: String(stateOf(r, 'm.room.topic').topic ?? '').slice(0, MSG_MAX), ts: r.state.get('m.room.create|')?.origin_server_ts ?? 0 };
  }).sort((a, b) => b.ts - a.ts);
}
/** 보낸 신청: 내가 만든 방에서 상대가 아직 초대 상태인 것 */
export function sent(c: MatrixClient): Ask[] {
  const me = c.session.userId;
  return [...c.rooms.values()].filter((r) => !r.invite && isChonRoom(r) && asker(r) === me).flatMap((r) => {
    const [who, m] = Object.entries(r.members).find(([id]) => id !== me) ?? [];
    return who && m?.membership === 'invite' ? [{ rid: r.id, who, name: m.name || who.slice(1).split(':')[0]!, avatar: m.avatar, msg: String(stateOf(r, 'm.room.topic').topic ?? ''), ts: r.state.get('m.room.create|')?.origin_server_ts ?? 0 }] : [];
  });
}

async function storyOf(c: MatrixClient, user: string): Promise<string | null> {
  try { return (await c.call<{ room_id: string }>('GET', `/directory/room/${encodeURIComponent(storyAlias(user))}`)).room_id; } catch { return null; }
}
async function addChon(c: MatrixClient, user: string, group = '') {
  const rid = await storyOf(c, user);
  if (!rid) { const people = { ...rec(c.account.get(CHON_PEOPLE)?.people) }; people[user] = { ...rec(people[user]), ...(group && { group: group.slice(0, 20) }) }; await c.setAccount(CHON_PEOPLE, { people }); return; }
  const blogs = { ...rec(c.account.get(SUBSCRIBE)?.blogs) }; blogs[rid] = { ...rec(blogs[rid]), ...subscribeRecord(rid, null), ...(group && { group: group.slice(0, 20) }) };
  await c.setAccount(SUBSCRIBE, { blogs });
  try { await c.join(rid); } catch { /* 비공개면 새 글은 1촌 목록에서 들어갈 때 본다 */ }
}

/** 1촌 신청 보내기 */
export async function ask(c: MatrixClient, peer: string, msg: string) {
  const me = c.session.userId; if (peer === me) throw new KitError('invalid', '나에게는 신청할 수 없어요.');
  if (blockedOf(c).includes(peer)) throw new KitError('invalid', '차단한 사람에게는 신청할 수 없어요.');
  if (sent(c).some((x) => x.who === peer)) throw new KitError('invalid', '이미 신청했어요. 상대가 답하면 알려 드려요.');
  const story = await storyOf(c, peer);
  if (story) { try { const s = await c.call<{ on?: boolean }>('GET', `/rooms/${encodeURIComponent(story)}/state/${CHON_OPEN}/`); if (s.on === false) throw new KitError('invalid', '지금은 1촌 신청을 받지 않는 분이에요.'); } catch (e) { if (e instanceof KitError) throw e; } }
  const text = msg.replace(/\s+/g, ' ').trim().slice(0, MSG_MAX);
  await c.create({ preset: 'private_chat', name: '1촌 신청', ...(text && { topic: text }), invite: [peer], initial_state: [{ type: KIND, state_key: '', content: { kind: 'chon' } }] }); void import('./talk-points.ts').then((m) => m.evt('chonAsk', peer)).catch(() => {});
}
/** 수락: 상대 스토리를 그룹과 함께 내 1촌에 넣는다 */
export async function accept(c: MatrixClient, rid: string, group = '') {
  const r = c.rooms.get(rid); if (!r) return; const who = asker(r);
  await c.join(rid); await addChon(c, who, group); void import('./talk-points.ts').then((m) => m.evt('chon', who)).catch(() => {});
}
export const decline = (c: MatrixClient, rid: string) => c.leave(rid);
/** 신고: 톡 서버의 방 신고(운영자가 본다). 서버가 받지 못해도 차단은 이어서 한다 */
export async function report(c: MatrixClient, rid: string, msg: string) { await c.call('POST', `/rooms/${encodeURIComponent(rid)}/report`, { reason: `1촌 신청 신고: ${msg.slice(0, 100)}` }).catch(() => {}); }

/** 새 소식마다: 상대가 수락한 내 신청은 1촌에 넣고 방을 나간다. 신청한 사람이 나간 방은 나도 나간다. 신청받기를 껐으면 새 신청은 거절한다 */
let busy = false;
export async function settleChon(c: MatrixClient) {
  if (busy) return; busy = true;
  try {
    const me = c.session.userId, open = chonOpen(c), blocked = new Set(blockedOf(c));
    for (const r of [...c.rooms.values()].filter(isChonRoom)) {
      const from = asker(r);
      if (r.invite) { if (!open || blocked.has(from)) await c.leave(r.id).catch(() => {}); continue; }
      const other = Object.entries(r.members).find(([id]) => id !== me);
      if (from === me && other?.[1].membership === 'join') { await addChon(c, other[0]); void import('./talk-points.ts').then((m) => m.evt('chon', other[0])).catch(() => {}); await c.leave(r.id).catch(() => {}); }
      else if (from === me && other && other[1].membership === 'leave') await c.leave(r.id).catch(() => {}); // 거절
      else if (from !== me && r.members[from]?.membership === 'leave') await c.leave(r.id).catch(() => {});
    }
  } finally { busy = false; }
}
/** 신청받기 켜고 끄기: 계정 자료와 내 공개 스토리 상태에 함께 둔다 */
export async function setChonOpen(c: MatrixClient, on: boolean) {
  await c.setAccount(CHON_SET, { ...rec(c.account.get(CHON_SET)), open: on });
  const rid = await storyOf(c, c.session.userId); if (rid) await c.setState(rid, CHON_OPEN, { on });
}
