import { stateOf, type MatrixClient, type Room, type Msg } from './matrix.ts';
import { VIEW_ONCE, VIEWED, canOpenOnce, setRole, ROLES, ROLE_COLORS, chatStreak } from './kit/world.ts';
import { PIN_UNTIL, PIN_DURATIONS, pinUntil, pinExpired, MINI, MINI_APPS, miniUrl, STREAK_REPAIR } from './kit/world2.ts';
import { pin } from './kit/pins.ts';
import { canDeleteForAll } from './kit/edit.ts';
import type { TEvent } from './kit/event.ts';

export const object = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
export const mediaUrl = (v: unknown): v is string => typeof v === 'string' && v.length <= 500 && /^mxc:\/\/[\w.-]+\/[\w-]+$/.test(v);
export const eventOf = (m: Msg): TEvent => ({ event_id: m.id, sender: m.sender, type: 'm.room.message', origin_server_ts: m.ts, content: object(m.content), redacted: m.deleted });
const numbers = (v: unknown) => Object.fromEntries(Object.entries(object(v)).filter(([k, n]) => k.startsWith('$') && k.length <= 512 && typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= 8.64e15)) as Record<string, number>;
export const power = (r: Room, me: string) => { const p = stateOf(r, 'm.room.power_levels'), n = object(p.users)[me] ?? p.users_default ?? 0; return typeof n === 'number' && Number.isFinite(n) ? n : 0; };
export function mayState(r: Room, me: string, type: string) {
  const p = stateOf(r, 'm.room.power_levels'), n = object(p.events)[type] ?? p.state_default ?? 50;
  return !r.encrypted && !r.invite && typeof n === 'number' && Number.isFinite(n) && power(r, me) >= n;
}
export function roles(r: Room) {
  const users = Object.fromEntries(Object.entries(object(stateOf(r, ROLES).users)).filter(([u, role]) => r.members[u]?.membership === 'join' && typeof role === 'string' && role.trim().length > 0 && role.length <= 10));
  const colors = Object.fromEntries(Object.entries(object(stateOf(r, ROLES).colors)).filter(([role, color]) => role.length <= 10 && ROLE_COLORS.some((c) => c === color)));
  return { users: users as Record<string, string>, colors };
}
export async function saveRole(c: MatrixClient, r: Room, user: string, role: string | null) {
  if (power(r, c.session.userId) < 100 || !mayState(r, c.session.userId, ROLES) || r.members[user]?.membership !== 'join') throw new Error('방장만 이름표를 바꿀 수 있어요.');
  await c.setState(r.id, ROLES, setRole(roles(r), user, role));
}
export const activePins = (r: Room, now = Date.now()) => {
  const raw = stateOf(r, PIN_UNTIL), valid = numbers(raw);
  return r.encrypted ? [] : r.pinned.filter((id) => (!Object.hasOwn(raw, id) || Object.hasOwn(valid, id)) && !pinExpired(valid, id, now));
};
export async function pinFor(c: MatrixClient, r: Room, id: string, duration: keyof typeof PIN_DURATIONS, now = Date.now()) {
  if (!mayState(r, c.session.userId, PIN_UNTIL) || !mayState(r, c.session.userId, 'm.room.pinned_events') || !Object.hasOwn(PIN_DURATIONS, duration) || !r.msgs.some((m) => m.id === id && !m.deleted && !isOnce(m))) throw new Error('이 메시지는 공지로 올릴 수 없어요.');
  await c.setState(r.id, PIN_UNTIL, pinUntil(numbers(stateOf(r, PIN_UNTIL)), id, duration, now));
  await c.setPinned(r.id, pin(activePins(r, now), id));
}
/** 되살린 날 (한국 날짜 번호). 30일에 한 번만 인정한다 */
export function repairedDays(r: Room): number[] {
  const v = stateOf(r, STREAK_REPAIR).days, out: number[] = [];
  for (const d of (Array.isArray(v) ? v.slice(-12) : []).filter((x): x is number => Number.isInteger(x) && x > 0 && x < 1e6).sort((a, b) => a - b)) if (!out.length || d - out.at(-1)! >= 30) out.push(d);
  return out;
}
export function streak(r: Room, me: string, now = Date.now()) {
  const ids = Object.keys(r.members).filter((id) => ['join', 'invite'].includes(r.members[id]!.membership));
  if (r.encrypted || r.title || ids.length !== 2 || !ids.includes(me)) return null;
  const peer = ids.find((id) => id !== me)!, fixed = repairedDays(r).flatMap((d) => [me, peer].map((sender) => ({ event_id: `$fix${d}${sender}`, sender, type: 'm.room.message', origin_server_ts: d * 86_400_000 - 9 * 3_600_000 + 1, content: {} })));
  return chatStreak([...r.msgs.filter((m) => !m.deleted && Number.isFinite(m.ts) && m.ts >= 0 && m.ts <= now).map(eventOf), ...fixed], me, peer, now);
}
export function miniPath(content: unknown) {
  const v = object(content), id = object(v[MINI]).id;
  if (v.msgtype !== MINI || typeof id !== 'string' || !MINI_APPS.some((a) => a.id === id)) return null;
  return new URL(miniUrl(id)).hash;
}
export const isOnce = (m: Msg) => Object.hasOwn(object(m.content), VIEW_ONCE);
export const onceValid = (m: Msg) => !m.deleted && typeof m.id === 'string' && m.id.startsWith('$') && m.id.length <= 512 && typeof m.sender === 'string' && m.sender.startsWith('@') && m.sender.length <= 512 && Number.isSafeInteger(m.ts) && m.ts >= 0 && m.content?.[VIEW_ONCE] === true && m.content.msgtype === 'm.image' && mediaUrl(m.content.url);
export const viewed = (r: Room) => { const v = r.mine.get(VIEWED)?.ids; return Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && s.startsWith('$') && s.length <= 512) : []; };
export const canView = (r: Room, m: Msg, me: string) => !r.encrypted && onceValid(m) && canOpenOnce(eventOf(m), me, viewed(r));
export const OPENED = 'com.kkakkabatalk.once_opened';
const opening = new Set<string>();
export async function openOnce(c: MatrixClient, r: Room, m: Msg, txn: string) {
  const key = `${c.session.userId}|${r.id}|${m.id}`;
  if (!canView(r, m, c.session.userId) || opening.has(key)) throw new Error('이미 열었거나 열 수 없는 사진이에요.');
  opening.add(key);
  try {
    const blob = await c.image(m.content!.url as string);
    if (!canView(r, m, c.session.userId)) throw new Error('이미 열었거나 삭제된 사진이에요.');
    await c.setAccount(VIEWED, { ids: [...viewed(r), m.id] }, r.id);
    // 원본 삭제는 작성자 세션에서만 요청하며, 실패해도 열람 기록은 남긴다.
    let notified = true;
    try { await c.event(r.id, OPENED, { eventId: m.id }, txn); } catch { notified = false; }
    return { blob, notified };
  } finally { opening.delete(key); }
}
export async function deleteOpened(c: MatrixClient, r: Room, now = Date.now()) {
  if (r.encrypted) return;
  for (const m of r.msgs) {
    if (!onceValid(m) || m.sender !== c.session.userId || !canDeleteForAll(eventOf(m), c.session.userId, now, power(r, c.session.userId) >= 50)) continue;
    if (!r.extra.some((e) => !e.redacted && e.type === OPENED && e.sender !== m.sender && r.members[e.sender]?.membership === 'join' && Number.isSafeInteger(e.origin_server_ts) && e.origin_server_ts >= m.ts && e.origin_server_ts <= now && object(e.content).eventId === m.id)) continue;
    await c.remove(r.id, m.id, `once.${m.id}`);
  }
}
