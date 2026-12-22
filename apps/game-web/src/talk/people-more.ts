/** 친구 더하기: 알 수도 있는 친구, 친한 친구, 우정 배지, 불꽃 되살리기 */
import { h, raw, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { suggestFriends } from './kit/contacts2.ts';
import { emptyProfile, friendshipBadges, PROFILE2, setClose } from './kit/profile2.ts';
import { repairContent, STREAK_REPAIR, streakWithRepair } from './kit/world2.ts';
import { blockedOf, friendsOf } from './friends.ts';
import { kindOf, others, type MatrixClient, type Room } from './matrix.ts';
import { repairedDays, streak } from './world-wire.ts';
import { actBtn } from './session.ts';

/** 같은 방이나 모임에 함께 있는 사람 가운데 겹치는 곳이 많은 순서. 연락처는 쓰지 않는다 */
export function maybeFriends(c: MatrixClient, n = 5) {
  const me = c.session.userId, d = friendsOf(c), friends = Object.keys(d.friends), seen = new Map<string, { friendsOf: Set<string>; spaces: string[] }>();
  for (const r of c.rooms.values()) {
    const list = others(r, me); if (r.invite || list.length < 2 || list.length > 200) continue;
    for (const id of list) { const x = seen.get(id) ?? { friendsOf: new Set<string>(), spaces: [] }; x.spaces.push(r.id); for (const o of list) if (o !== id) x.friendsOf.add(o); seen.set(id, x); }
  }
  return suggestFriends({ id: me, friends, spaces: [...c.rooms.keys()], blocked: blockedOf(c), dismissed: [...(d.skip ?? []), ...Object.keys(d.gone ?? {})] }, [...seen].map(([id, x]) => ({ id, friendsOf: [...x.friendsOf], spaces: x.spaces }))).slice(0, n)
    .map((x) => ({ id: x.id, why: x.mutual ? `함께 아는 친구 ${x.mutual}명` : `함께 있는 모임 ${seen.get(x.id)!.spaces.length}곳` }));
}

export const closeFriends = (c: MatrixClient) => { const v = c.account.get(PROFILE2)?.close, f = friendsOf(c).friends; return (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === 'string' && !!f[x]); };
export function openClose(c: MatrixClient) {
  const all = Object.entries(friendsOf(c).friends), now = new Set(closeFriends(c)), name = (id: string) => friendsOf(c).friends[id]?.name ?? [...c.rooms.values()].find((r) => r.members[id])?.members[id]!.name ?? id;
  const checks = all.map(([id]) => ({ id, el: h('input', { type: 'checkbox', 'aria-label': name(id), checked: now.has(id) }) }));
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '친한 친구'), h('p', { class: 'muted' }, '나만 보는 목록이에요. 스토리를 만들거나 초대할 때 먼저 골라져 있어요.'),
    ...(checks.length ? checks.map((x) => h('label', { class: 'talk-pickrow' }, x.el, h('span', {}, raw(name(x.id))))) : [h('p', {}, '친구를 먼저 추가해 주세요.')]),
    actBtn('저장', 'btn--block', async () => { const p = setClose(emptyProfile(), checks.filter((x) => x.el.checked).map((x) => x.id), all.map(([id]) => id)); await c.setAccount(PROFILE2, { ...c.account.get(PROFILE2), close: p.close }); m.close(); toast('저장했어요'); })), { label: '친한 친구' });
}

const dmOf = (c: MatrixClient, id: string) => [...c.rooms.values()].find((r) => !r.invite && !r.title && !r.encrypted && kindOf(r) === '' && others(r, c.session.userId).join() === id);
/** 친구 프로필에 붙는 배지와 스토리 바로 가기 */
export function friendExtras(c: MatrixClient, id: string, go: (href: string) => void): HTMLElement[] {
  const f = friendsOf(c).friends[id], dm = dmOf(c, id), badges = friendshipBadges(f?.added, dm ? streak(dm, c.session.userId)?.days ?? 0 : 0, Date.now());
  const story = [...c.rooms.values()].find((r) => !r.invite && kindOf(r) === 'story' && r.state.get('m.room.create|')?.sender === id);
  return [...(badges.length ? [h('p', { class: 'talk-badges' }, ...badges.map((x) => h('span', {}, x)))] : []), ...(story ? [actBtn('스토리 보기', 'btn--ghost btn--block', async () => go(`#/story/${encodeURIComponent(story.id)}`))] : [])];
}

/** 끊긴 불꽃을 되살릴 수 있으면 그 일을 돌려준다 (둘이 합쳐 30일에 한 번, 포인트 없음) */
export function streakRepair(c: MatrixClient, r: Room) {
  const me = c.session.userId, peer = others(r, me); if (r.title || r.encrypted || peer.length !== 1) return null;
  const days = repairedDays(r), s = streakWithRepair(r.msgs.filter((m) => !m.deleted).map((m) => ({ event_id: m.id, sender: m.sender, type: 'm.room.message', origin_server_ts: m.ts, content: {} })), me, peer[0]!, days, Date.now());
  return s.canRepair && s.gap !== null ? async () => { await c.setState(r.id, STREAK_REPAIR, repairContent(days, s.gap!)); toast(`불꽃 ${s.restored}일을 되살렸어요`); } : null;
}
