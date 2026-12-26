/** 방 더보기의 검사·검색·내보내기. DOM이나 서버에 접근하지 않는다. */
import { GROUP, others, roomTitle, stateOf, type MatrixClient, type Msg, type Room } from './matrix.ts';
import { search } from './kit/drawer.ts';
import { isUserId } from './kit/contacts.ts';
import { isOnce, mayState, object, power } from './world-wire.ts';

export const CONTACT = 'com.kkakkabatalk.contact';
export const KEYWORDS = 'com.kkakkabatalk.keywords';
export interface Contact { userId: string; name: string }

export function contactOf(content: unknown): Contact | null {
  const v = object(object(content)[CONTACT]);
  if (typeof v.user_id !== 'string' || v.user_id.length > 255 || !isUserId(v.user_id) ||
      typeof v.name !== 'string' || !v.name.trim() || v.name.length > 40 || /[\u0000-\u001f\u007f]/.test(v.name)) return null;
  // 친구 기능과 같은 아이디 형식을 쓰되 잘못된 서버 이름·포트도 거른다.
  const server = v.user_id.slice(v.user_id.indexOf(':') + 1), [host, port] = server.split(':');
  if (!host || host.length > 253 || host.split('.').some((s) => !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(s) || s.length > 63) ||
      (port !== undefined && (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535))) return null;
  return { userId: v.user_id, name: v.name };
}

export function keywordWords(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>(), words: string[] = [];
  for (const v of value) {
    if (typeof v !== 'string') continue;
    const word = v.trim();
    if (!word || word.length > 20 || /[\u0000-\u001f\u007f]/.test(word) || seen.has(word.toLowerCase())) continue;
    seen.add(word.toLowerCase()); words.push(word);
    if (words.length === 10) break;
  }
  return words;
}
export const savedKeywords = (c: Pick<MatrixClient, 'account'>): string[] => { const v = c.account.get(KEYWORDS), off = keywordWords(v?.off); return keywordWords(v?.words).filter((w) => !off.includes(w)); }; // 잠시 끈 말은 뺀다
export function keywordHit(words: readonly string[], body: string): string | null {
  const text = body.toLowerCase();
  return keywordWords(words).find((word) => text.includes(word.toLowerCase())) ?? null;
}

export const canRoomState = (r: Room, me: string, type: string): boolean =>
  r.members[me]?.membership === 'join' && mayState(r, me, type);
export const isLinkRoom = (r: Room, me: string): boolean => !!r.title.trim() && (others(r, me).length >= 2 || stateOf(r, GROUP).v === 1);
export const linkOpen = (r: Room): boolean => stateOf(r, 'm.room.join_rules').join_rule === 'public';
/** 켜 둔 링크는 사람이 줄거나 방 이름이 없어져도 끌 수 있어야 한다 */
export const canCloseLink = (r: Room, me: string): boolean => linkOpen(r) && canRoomState(r, me, 'm.room.join_rules');
export const canInviteLink = (r: Room, me: string): boolean => isLinkRoom(r, me) && power(r, me) >= 100 && canRoomState(r, me, 'm.room.join_rules');

export function loadedMessages(rooms: readonly Room[]): { room: Room; message: Msg }[] {
  const rows = new Map<string, { room: Room; message: Msg }>();
  for (const room of rooms) for (const message of room.msgs) {
    const old = rows.get(message.id);
    // 겹친 기록에서는 지워진 상태를 우선한다.
    if (!old || message.deleted) rows.set(message.id, { room, message });
  }
  return [...rows.values()].filter(({ message: m }) => Number.isFinite(m.ts) && Math.abs(m.ts) <= 8.64e15)
    .sort((a, b) => a.message.ts - b.message.ts || a.message.id.localeCompare(b.message.id));
}
const searchable = (m: Msg) => !m.deleted && !m.poll && !isOnce(m);
export function roomSearch(rooms: readonly Room[], query: string, sender = '') {
  return search(loadedMessages(rooms).filter(({ message: m }) => searchable(m) && (!sender || m.sender === sender))
    .map(({ message: m }) => ({ event_id: m.id, sender: m.sender, origin_server_ts: m.ts, type: 'm.room.message',
      content: { ...m.content, body: m.body, msgtype: m.content?.msgtype ?? (m.image ? 'm.image' : m.file ? 'm.file' : 'm.text') } })), query, Number.MAX_SAFE_INTEGER);
}
export function firstOnDate(rooms: readonly Room[], date: string, sender = ''): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const at = new Date(`${date}T00:00:00`);
  if (!Number.isFinite(at.getTime()) || localDay(at) !== date) return null;
  return loadedMessages(rooms).find(({ message: m }) => searchable(m) && m.ts >= at.getTime() && (!sender || m.sender === sender))?.message.id ?? null;
}
const two = (n: number) => String(n).padStart(2, '0');
const localDay = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const oneLine = (s: string) => s.replace(/[\r\n\u0000-\u001f\u007f]/g, ' ');

/** UTF-8로 저장할 글. 날짜·시각은 기기 시간대이며 맨 앞에 BOM을 붙인다. */
export function exportChatText(rooms: readonly Room[], me: string): string {
  const lines = ['\uFEFF' + oneLine(rooms[0] ? roomTitle(rooms[0], me) : '대화') + ' 대화 내용', '불러온 대화만 들어 있어요.', ''];
  let day = '';
  for (const { room, message: m } of loadedMessages(rooms)) {
    const d = new Date(m.ts), next = localDay(d);
    if (next !== day) { day = next; lines.push(`--------------- ${day} ---------------`); }
    const name = oneLine(room.members[m.sender]?.name || (m.sender === me ? '나' : m.sender));
    const media = m.image || m.file || ['m.image', 'm.file', 'm.audio', 'm.video'].includes(String(m.content?.msgtype));
    const body = m.deleted || isOnce(m) ? '(볼 수 없는 메시지)' : media
      ? oneLine(typeof m.content?.filename === 'string' ? m.content.filename : m.body || '첨부 파일') : m.body;
    lines.push(`[${name}] [${two(d.getHours())}:${two(d.getMinutes())}] ${body}`);
  }
  return lines.join('\r\n') + '\r\n';
}
