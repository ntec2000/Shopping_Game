/**
 * Matrix Client-Server API 중 글자 채팅에 필요한 부분만 쓰는 작은 클라이언트.
 * 주소는 항상 같은 출처의 /_matrix (개발 서버·프록시가 Synapse로 넘김) → CSP connect-src 'self' 그대로.
 * 비밀 대화방의 잠그고 여는 일은 crypt.ts가 한다. 준비되지 않았으면 그 방에는 아무것도 보내지 않는다.
 */
import { isMedia, mediaName, STICKER } from './media-name.ts';
import { NO_NAME, noName } from '../ui/access-gate.ts';
import { tr } from '../ui/dom.ts';
import type { Device } from './kit/secure.ts';
import type { TEvent } from './kit/event.ts';
import { toContent, type Member } from './kit/mention.ts';
import { POLL_START } from './kit/poll.ts';
import { muteRule, pinTag } from './kit/roomlist.ts';
import { PIN_UNTIL } from './kit/world2.ts';
import { mediaKind } from './msg-view.ts';
import { PUBLIC_PROFILE, publicStatus } from './profile-extra-data.ts';

export interface Msg { id: string; sender: string; body: string; ts: number; image?: { mxc: string; w?: number; h?: number }; file?: { mxc: string; size: number; /** 바로 재생할 수 있는 파일 */ play?: 'video' | 'audio' }; replyTo?: string; deleted?: boolean; poll?: boolean; /** 아직 열지 못한 비밀 글 */ locked?: boolean; /** 부른 사람들 */ mentions?: string[]; /** 원래 내용 (전달·모아 보기용) */ content?: Record<string, unknown>; /** 들어옴·나감 같은 방 안내 줄 */ note?: Note }
export type NoteKind = 'join' | 'leave' | 'kick' | 'ban' | 'unban' | 'invite' | 'knock';
export interface Note { kind: NoteKind; who: string; by?: string; how?: 'link' | 'invite' }
export interface Room { id: string; title: string; members: Record<string, { name: string; membership: string; avatar?: string; /** 지금 상태가 된 시각 */ since?: number }>; msgs: Msg[]; /** 들어옴·나감 안내 줄. 글(msgs)과 따로 둔다: 게시판·장터처럼 msgs를 글로 세는 곳이 많다 */ notes?: Msg[]; encrypted: boolean; invite: boolean; unread: number; /** 사람마다 어디까지 읽었는지(시각) */ reads: Record<string, number>; /** 더 앞의 대화를 받을 자리. 비어 있으면 처음까지 본 것 */ prev: string; /** 공감·투표 이벤트 */ extra: TEvent[]; /** 공지로 올린 메시지 */ pinned: string[]; /** 목록 위에 고정 */ fav: boolean; /** 방 상태: '종류|키' → 마지막 값 (방 종류·권한·규칙·우리 기능) */ state: Map<string, TEvent>; /** 이 방에 대한 내 설정 */ mine: Map<string, Record<string, unknown>> }
export interface Session { userId: string; token: string; deviceId?: string }
export const PIN_KEY = 'kkb-talk-pin'; // PIN으로 잠근 로그인 (pin.ts)
export type Rooms = Map<string, Room>;

interface Ev { type: string; event_id?: string; sender: string; state_key?: string; origin_server_ts?: number; redacts?: string; content: Record<string, unknown> }
interface AccountData { events?: { type: string; content: Record<string, unknown> }[] }
interface JoinedRoom { account_data?: AccountData; state?: { events?: Ev[] }; timeline?: { events?: Ev[]; limited?: boolean; prev_batch?: string }; ephemeral?: { events?: { type: string; content: Record<string, unknown> }[] }; unread_notifications?: { notification_count?: number } }
export interface SyncRes { next_batch: string; to_device?: { events?: unknown[] }; device_lists?: { changed?: string[]; left?: string[] }; device_one_time_keys_count?: Record<string, number>; device_unused_fallback_key_types?: string[]; account_data?: AccountData; rooms?: { join?: Record<string, JoinedRoom>; invite?: Record<string, { invite_state?: { events?: Ev[] } }>; leave?: Record<string, unknown> } }

/** 비밀 대화를 잠그고 여는 부품 (crypt.ts) */
export interface Crypt {
  /** 받은 소식에서 열쇠를 챙기고, 새 열쇠가 온 방을 돌려준다 */
  sync(res: SyncRes): Promise<Set<string>>;
  encrypt(room: Room, type: string, content: object): Promise<Record<string, unknown>>;
  /** 내가 비밀 글을 보낸 적이 있는 방인지 */
  wasSecret(roomId: string): Promise<boolean>;
  decrypt(roomId: string, e: object): Promise<{ type: string; content: Record<string, unknown> } | null>;
  lock(data: Uint8Array): { data: Uint8Array<ArrayBuffer>; info: object };
  unlock(data: Uint8Array, info: object): Uint8Array<ArrayBuffer>;
  close(): void;
}

export class MatrixError extends Error {
  status: number; code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');

function loginSession(value: unknown): Session {
  const response = value && typeof value === 'object' ? value as { user_id?: unknown; access_token?: unknown; device_id?: unknown } : {};
  if (typeof response.user_id !== 'string' || !response.user_id || typeof response.access_token !== 'string' || !response.access_token || (response.device_id !== undefined && (typeof response.device_id !== 'string' || !response.device_id))) {
    throw new MatrixError(0, 'BAD_LOGIN_RESPONSE', '로그인 응답을 확인하지 못했어요. 다시 시도해 주세요.');
  }
  return { userId: response.user_id, token: response.access_token, ...(typeof response.device_id === 'string' ? { deviceId: response.device_id } : {}) };
}

/** 잠긴 사진·파일은 여는 열쇠를 주소 뒤(#)에 붙여 함께 다닌다 */
function mediaUrl(c: Record<string, unknown>): string {
  const f = c.file as { url?: unknown } | undefined, url = str(c.url) || (f && typeof f === 'object' ? str(f.url) : '');
  return !MXC.test(url) ? '' : str(c.url) ? url : `${url}#${encodeURIComponent(JSON.stringify({ ...f, type: str((c.info as { mimetype?: unknown } | undefined)?.mimetype) }))}`;
}
/** opened: 비밀 글을 이 기기에서 연 것. 서버가 주는 값으로는 켤 수 없다 */
function applyEvent(room: Room, e: Ev, opened = false) {
  const c = e.content ?? {}, said = e.type === 'm.room.message' || EXTRA.test(e.type);
  if (opened && !said) return; // 비밀 글 속에 방 이름·삭제 같은 명령을 숨겨 보낼 수 없게
  if (e.state_key === undefined && /^m\.room\.(name|encryption|pinned_events)$/.test(e.type)) return; // 권한 없는 사람이 보통 글처럼 보낸 방 설정은 따르지 않는다
  if (room.encrypted && said && !opened && e.type !== 'm.reaction') { push(room, e, '암호로 잠기지 않은 채 온 글이라 보여 드리지 않아요', { deleted: true }); return; }
  if (e.state_key !== undefined && (e.type !== 'm.room.member' || c.membership === 'knock')) room.state.set(`${e.type}|${e.state_key}`, { event_id: e.event_id ?? '', sender: e.sender, type: e.type, origin_server_ts: e.origin_server_ts ?? 0, content: c });
  if (e.type === 'm.room.name') room.title = str(c.name);
  else if (e.type === 'm.room.encryption') room.encrypted = true;
  else if (e.type === 'm.room.member' && e.state_key) { const old = room.members[e.state_key]; room.members[e.state_key] = { name: noName(e.state_key, str(c.displayname)) ? tr(NO_NAME) : str(c.displayname), membership: str(c.membership), avatar: str(c.avatar_url) || undefined, since: old?.membership === str(c.membership) ? old.since : e.origin_server_ts }; }
  else if (e.type === 'm.room.pinned_events') room.pinned = Array.isArray(c.pinned) ? c.pinned.filter((x): x is string => typeof x === 'string') : [];
  else if (EXTRA.test(e.type) && e.state_key === undefined) {
    if (!e.event_id || room.extra.some((x) => x.event_id === e.event_id)) return;
    room.extra.push({ event_id: e.event_id, sender: e.sender, type: e.type, origin_server_ts: e.origin_server_ts ?? 0, content: c });
    if (e.type === POLL_START) push(room, e, c[POLL_START] ? '투표' : GONE, c[POLL_START] ? { poll: true } : { deleted: true });
  }
  else if (e.type === 'm.room.redaction') { const x = room.extra.find((v) => v.event_id === (e.redacts ?? c.redacts)); if (x) { x.redacted = true; x.content = {}; } const m = room.msgs.find((x) => x.id === (e.redacts ?? c.redacts)); if (m) { m.body = GONE; m.deleted = true; delete m.image; delete m.file; delete m.replyTo; delete m.content; delete m.mentions; delete m.poll; } }
  else if (e.type === 'm.room.encrypted') push(room, e, '암호화된 메시지예요 (아직 볼 수 없어요)', { locked: true }), room.encrypted = true;
  else if (e.type === 'm.room.message') {
    const rel = c['m.relates_to'] as { rel_type?: string; event_id?: string; 'm.in_reply_to'?: { event_id?: unknown } } | undefined;
    const replyTo = str(rel?.['m.in_reply_to']?.event_id) || undefined;
    if (rel?.rel_type === 'm.replace') { // 고친 메시지: 쓴 사람이 같을 때만 원래 글을 바꾼다
      const m = room.msgs.find((x) => x.id === rel.event_id && x.sender === e.sender);
      const fresh = (c['m.new_content'] ?? {}) as Record<string, unknown>, next = str(fresh.body);
      if (m && !m.deleted && next) { m.body = next; m.content = { ...m.content, format: undefined, formatted_body: undefined, ...fresh, 'kkb.edited': Number(e.origin_server_ts) || Date.now() }; } // 전달 금지 같은 표시는 남긴다
      return;
    }
    if (!str(c.msgtype)) { push(room, e, GONE, { deleted: true }); return; }
    const url = mediaUrl(c);
    if (c.msgtype === 'm.image' && url) {
      const i = (c.info ?? {}) as { w?: unknown; h?: unknown }, n = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.round(v) : undefined);
      push(room, e, STICKER in c ? '스티커' : '사진', { image: { mxc: url, w: n(i.w), h: n(i.h) }, replyTo }); return;
    }
    if (url) { // 재생할 수 없는 형식은 내려받기로 보여 준다
      const { size, mimetype } = (c.info ?? {}) as { size?: unknown; mimetype?: unknown }, play = mediaKind(str(mimetype)) ?? undefined;
      push(room, e, str(c.filename) || str(c.body) || '파일', { file: { mxc: url, size: typeof size === 'number' ? size : 0, play }, replyTo }); return;
    }
    const ids = (c['m.mentions'] as { user_ids?: unknown } | undefined)?.user_ids, mentions = Array.isArray(ids) && ids.length ? ids.filter((x): x is string => typeof x === 'string') : undefined;
    push(room, e, replyTo ? str(c.body).replace(/^(> .*\n)+\n/, '') : str(c.body), { replyTo, ...(mentions && { mentions }) }); // 다른 앱이 답장 앞에 붙이는 인용 글은 뺀다
  }
}
function push(room: Room, e: Ev, body: string, more: Partial<Msg> = {}) {
  if (!e.event_id || room.msgs.some((m) => m.id === e.event_id)) return;
  const ts = typeof e.origin_server_ts === 'number' && Number.isFinite(e.origin_server_ts) && e.origin_server_ts >= 0 && e.origin_server_ts <= 8_640_000_000_000_000 ? e.origin_server_ts : 0;
  room.msgs.push({ id: e.event_id, sender: e.sender, body, ts, ...(!more.deleted && { content: e.content }), ...more });
  sawUntil(room, e.sender, ts); // 글을 쓴 사람은 그 앞까지 읽은 것으로 본다
}

const EXTRA = /^(m\.reaction|org\.matrix\.msc3381\.poll\.(start|response|end)|com\.kkakkabatalk\.\w+)$/;
/** 방 일정·앨범은 누구나 올린다. events를 주면 서버 기본값이 통째로 바뀌므로 나머지 기본값도 함께 적는다 */
export const ROOM = '11'; // shortcut: 12판부터 방장 권한 표기가 달라서(만든 사람은 users에 안 적힘) 11판으로 고정, 권한 읽는 곳을 모두 고치면 올린다
export const SHARED = { events: { 'com.kkakkabatalk.event': 0, 'com.kkakkabatalk.album': 0, 'm.room.name': 50, 'm.room.avatar': 50, 'm.room.canonical_alias': 50, 'm.room.power_levels': 100, 'm.room.history_visibility': 100, 'm.room.tombstone': 100, 'm.room.server_acl': 100, 'm.room.encryption': 100 } };
/** 들어가기를 신청한 사람 */
/** 단톡방 찾기에서 참여를 신청한 방. 방장이 받아 주면(초대) 다시 묻지 않고 바로 들어간다 */
const ASKED = (me: string) => `kkb-asked:${me}`;
const askedList = (me: string): string[] => { try { const v = JSON.parse(localStorage.getItem(ASKED(me)) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(-50) : []; } catch { return []; } };
const saveAsked = (me: string, l: string[]) => { try { localStorage.setItem(ASKED(me), JSON.stringify(l.slice(-50))); } catch { /* 이번만 */ } };
export const askedRoom = (me: string, id: string) => saveAsked(me, [...askedList(me).filter((x) => x !== id), id]);
export const asking = (r: Room) => Object.keys(r.members).filter((u) => r.members[u]!.membership === 'knock');
/** 신청을 받거나 거절할 수 있는지: 초대와 내보내기 권한이 모두 있을 때 */
export const canAnswer = (r: Room, me: string) => { const p = stateOf(r, 'm.room.power_levels') as { users?: Record<string, number>; users_default?: number; invite?: number; kick?: number }; return (p.users?.[me] ?? p.users_default ?? 0) >= Math.max(p.invite ?? 0, p.kick ?? 50); };
/** 단톡방 만들기로 연 방. 아직 혼자이거나 둘뿐이어도 초대 링크를 쓸 수 있다 */
export const GROUP = 'com.kkakkabatalk.group';
/** 1:1 대화에서는 두 사람 모두 공지를 올릴 수 있다 */
export const DM = { events: { ...SHARED.events, 'm.room.pinned_events': 0, [PIN_UNTIL]: 0 } };
const GONE = '삭제된 메시지예요', STATUS = 'com.kkakkabatalk.status';
const sawUntil = (room: Room, user: string, ts: number) => { room.reads[user] = Math.max(room.reads[user] ?? 0, ts); };
const MXC = /^mxc:\/\/([A-Za-z0-9.:\[\]-]+)\/([A-Za-z0-9_-]+)$/;

/** 들어옴·나감·내보냄을 대화 사이 안내 줄로. 이름·사진 바꾸기, 1:1 방의 시작, 방을 만든 사람의 입장은 적지 않는다 */
export function noteOf(before: string, now: string, target: string, sender: string, rule: string): Pick<Note, 'kind' | 'how'> | null {
  if (now === 'join') return before === 'join' ? null : { kind: 'join', how: before === 'invite' ? 'invite' : rule === 'public' ? 'link' : undefined };
  if (now === 'ban') return before === 'ban' ? null : { kind: 'ban' };
  if (now === 'invite') return before === 'invite' ? null : { kind: 'invite' };
  if (now === 'knock') return before === 'knock' ? null : { kind: 'knock' };
  if (now === 'leave') return before === 'ban' ? { kind: 'unban' } : before !== 'join' ? null : { kind: sender === target ? 'leave' : 'kick' };
  return null;
}
/** 이어서 같은 일이 생긴 사람들을 한 줄로 */
export function noteText(kind: NoteKind, who: string[], by = '', how?: Note['how']): string {
  const n = who.map((x) => `${x}님`).join(', ');
  const t = { knock: `${n}이 참여를 신청했어요`, join: `${n}이 들어왔어요`, leave: `${n}이 나갔어요`, kick: `${by}님이 ${n}을 내보냈어요`, ban: `${by}님이 ${n}을 내보냈어요. 다시 들어올 수 없어요`, unban: `${by}님이 ${n}이 다시 들어올 수 있게 했어요`, invite: `${by}님이 ${n}을 초대했어요` }[kind];
  return how === 'link' ? `${t} (초대 링크)` : how === 'invite' ? `${t} (초대받음)` : t;
}
function memberNote(room: Room, e: Ev, before: string) {
  const target = e.state_key!, x = noteOf(before, room.members[target]?.membership ?? '', target, e.sender, str(stateOf(room, 'm.room.join_rules').join_rule));
  if (!x) return;
  const people = Object.values(room.members).filter((p) => /^(join|invite)$/.test(p.membership)).length;
  if ((x.kind === 'join' || x.kind === 'invite') && (!room.title && people <= 2 || x.kind === 'join' && before === '' && r0(room) === target)) return;
  const name = (u: string) => (room.members[u]?.name ?? u).slice(0, 40), note: Note = { kind: x.kind, who: name(target), ...(x.kind !== 'join' && x.kind !== 'leave' && x.kind !== 'knock' && { by: name(e.sender) }), ...(x.how && { how: x.how }) };
  const list = room.notes ??= []; if (e.event_id && !list.some((m) => m.id === e.event_id)) list.push({ id: e.event_id, sender: target, ts: e.origin_server_ts ?? 0, body: noteText(note.kind, [note.who], note.by, note.how), note });
}
const r0 = (room: Room) => room.state.get('m.room.create|')?.sender ?? '';
/** /sync 응답을 방 목록에 반영한다 */
export function applySync(rooms: Rooms, res: SyncRes) {
  const get = (id: string, invite: boolean) => {
    let r = rooms.get(id);
    if (!r || r.invite !== invite) { r = { id, title: '', members: {}, msgs: [], encrypted: false, invite, unread: 0, reads: {}, prev: '', extra: [], pinned: [], fav: false, state: new Map(), mine: new Map() }; rooms.set(id, r); }
    return r;
  };
  for (const id of Object.keys(res.rooms?.leave ?? {})) rooms.delete(id);
  for (const [id, j] of Object.entries(res.rooms?.join ?? {})) {
    const first = !rooms.has(id) || rooms.get(id)?.invite;
    const r = get(id, false);
    for (const e of j.account_data?.events ?? []) r.mine.set(e.type, e.content);
    for (const e of j.account_data?.events ?? []) if (e.type === 'm.tag') r.fav = 'm.favourite' in ((e.content.tags as object | undefined) ?? {});
    if (j.timeline?.limited) { r.msgs = []; r.extra = []; r.notes = []; r.prev = j.timeline.prev_batch ?? ''; } // 중간이 빠졌으므로 이어 붙이지 않고, 앞부분은 '이전 대화'로 받는다
    else if (first) r.prev = j.timeline?.prev_batch ?? '';
    for (const e of j.state?.events ?? []) applyEvent(r, e);
    for (const e of j.timeline?.events ?? []) { const before = e.type === 'm.room.member' && e.state_key ? r.members[e.state_key]?.membership ?? '' : null; applyEvent(r, e); if (before !== null) memberNote(r, e, before); }
    for (const e of j.ephemeral?.events ?? []) {
      if (e.type === 'm.typing') r.mine.set('m.typing', { user_ids: Array.isArray(e.content.user_ids) ? e.content.user_ids.filter((u): u is string => typeof u === 'string' && u.length <= 255 && r.members[u]?.membership === 'join').slice(0, 300) : [], at: Date.now() });
      if (e.type === 'm.receipt') for (const x of Object.values(e.content)) {
        if (!x || typeof x !== 'object') continue;
        const read = x as Partial<Record<'m.read' | 'm.read.private', Record<string, { ts?: number }>>>;
        for (const [user, v] of [...Object.entries(read['m.read'] ?? {}), ...Object.entries(read['m.read.private'] ?? {})]) if (typeof v?.ts === 'number' && Number.isFinite(v.ts)) sawUntil(r, user, v.ts);
      }
    }
    r.unread = j.unread_notifications?.notification_count ?? r.unread;
  }
  for (const [id, i] of Object.entries(res.rooms?.invite ?? {})) {
    const room = get(id, true);
    for (const e of i.invite_state?.events ?? []) applyEvent(room, e);
  }
}

/** 방 상태 값 하나. 없으면 빈 객체 */
export const stateOf = (r: Room, type: string, key = ''): Record<string, unknown> => r.state.get(`${type}|${key}`)?.content ?? {};
/** 같은 종류의 방 상태 모두 (일정·카드처럼 여러 개인 것) */
export const statesOf = (r: Room, type: string): (TEvent & { state_key: string })[] => [...r.state].filter(([k, e]) => k.startsWith(`${type}|`) && Object.keys(e.content).length > 0).map(([k, e]) => ({ ...e, state_key: k.slice(type.length + 1) }));
/**
 * 방 일정·앨범: 올린 사람마다 한 칸(state_key = 그 사람 아이디)에 { items: { id: 내용 } }로 둔다.
 * '@'로 시작하는 칸은 서버가 본인만 쓰게 막으므로 다른 사람이 고치거나 지우지 못한다. 관리자는 HIDDEN으로 가린다.
 */
export const HIDDEN = 'com.kkakkabatalk.hidden';
export const sharedOf = (r: Room, type: string): (TEvent & { state_key: string })[] => {
  const ids = stateOf(r, HIDDEN).ids, gone = new Set(Array.isArray(ids) ? ids : []);
  return statesOf(r, type).filter((e) => e.state_key === e.sender && e.content.items && typeof e.content.items === 'object').flatMap((e) => Object.entries(e.content.items as Record<string, unknown>).slice(0, maxOf(type))
    .filter(([id, v]) => v && typeof v === 'object' && !gone.has(`${e.sender}|${id}`))
    .map(([id, v]) => { const at = (v as { at?: unknown }).at; return { ...e, event_id: `${e.event_id}/${id}`, state_key: id, origin_server_ts: typeof at === 'number' && at > 0 && at < e.origin_server_ts ? at : e.origin_server_ts, content: v as Record<string, unknown> }; }));
};
const SHARED_MAX = 50;
/** 할 일 표시와 결재는 글이 짧아 더 많이 둔다. shortcut: 한 칸은 65KB까지, 넘으면 달마다 칸을 나눈다 */
const maxOf = (type: string) => /\.work(done|sign)$/.test(type) ? 200 : SHARED_MAX;
export const isSpace = (r: Room) => stateOf(r, 'm.room.create').type === 'm.space';
/** 채팅 목록에 나오는 방인지. 게시판·스토리 같은 공간은 만들 때 com.kkakkabatalk.kind로 표시해 자기 화면에서만 보여 준다 */
export const KIND = 'com.kkakkabatalk.kind';
export const SHOPCHAT = 'com.kkakkabatalk.shopchat';
/** 방 종류. 초대장에는 서버가 기본 정보만 담아 주므로 만들 때 m.room.create에도 적어 둔다 */
export const kindOf = (r: Room) => str(stateOf(r, KIND).kind) || str(stateOf(r, 'm.room.create')[KIND]);
export const isChat = (r: Room) => !isSpace(r) && !kindOf(r) && stateOf(r, 'm.room.create')['com.kkakkabatalk.story'] !== true; // 종류 표시가 없는 옛 스토리 방도 채팅 목록에 넣지 않는다
/** 사람과 주고받는 방 모두: 채팅에 매장 톡과 상담 톡을 더한 것. 안 읽은 수와 알림에 쓴다 */
export const isTalk = (r: Room) => isChat(r) || /^(shop|desk)chat$/.test(kindOf(r));

/** 나 말고 방에 있는(또는 초대된) 사람 */
export const others = (r: Room, me: string) => Object.keys(r.members).filter((id) => id !== me && /^(join|invite)$/.test(r.members[id]!.membership));
export const roomTitle = (r: Room, me: string) => (r.encrypted && r.title === '비밀 대화' && others(r, me).length === 1 ? `🔒 ${r.members[others(r, me)[0]!]!.name}` : r.title) || others(r, me).map((id) => r.members[id]!.name).join(', ') || '대화 상대 없음';
/** 이 글을 읽을 수 있는 사람(쓴 사람 빼고, 지금 방에 들어와 있고 글이 올라오기 전부터 있던 사람)을 읽은 사람과 안 읽은 사람으로 나눈다. 초대만 받은 사람은 읽을 수 없으니 세지 않는다 */
export const readers = (r: Room, m: Msg) => { const ids = Object.keys(r.members).filter((id) => id !== m.sender && r.members[id]!.membership === 'join' && (r.members[id]!.since ?? 0) <= m.ts); return { read: ids.filter((id) => (r.reads[id] ?? 0) >= m.ts), not: ids.filter((id) => (r.reads[id] ?? 0) < m.ts) }; };
export const unreadBy = (r: Room, m: Msg) => readers(r, m).not.length;
/** 작은 대화에 쓴 글이면 그 대화가 달린 첫 글 */
export const threadOf = (m: Msg): string | undefined => { const r = m.content?.['m.relates_to'] as { rel_type?: unknown; event_id?: unknown } | undefined; return r?.rel_type === 'm.thread' && typeof r.event_id === 'string' ? r.event_id : undefined; };
/** 첫 글이 화면에 있는 작은 대화를 묶는다. 잠근 방은 그대로 둔다 */
export function sideChats<T extends { m: Msg; room: Room }>(list: readonly T[]): Map<string, T[]> {
  const ids = new Set(list.filter((x) => !threadOf(x.m)).map((x) => x.m.id)), out = new Map<string, T[]>();
  for (const x of list) { const id = threadOf(x.m); if (id && ids.has(id) && !x.room.encrypted) out.set(id, [...out.get(id) ?? [], x]); }
  return out;
}
export const lastTs = (r: Room) => r.msgs.at(-1)?.ts ?? 0;

/** 같은 사람과의 1:1 방들(동시에 말을 걸면 둘이 생길 수 있다). 첫 번째가 보낼 방이고, 양쪽 화면에서 같은 방이 뽑힌다 */
export function twins(rooms: Rooms, r: Room, me: string): Room[] {
  const peer = (x: Room) => { const o = others(x, me); return !x.invite && !x.title && !x.encrypted && o.length === 1 ? o[0]! : null; };
  const p = peer(r);
  if (!p) return [r];
  const waits = (x: Room) => Number(x.members[p]!.membership !== 'join');
  return [...rooms.values()].filter((x) => peer(x) === p).sort((a, b) => waits(a) - waits(b) || (a.id < b.id ? -1 : 1));
}

/** 'minsu' 또는 '@minsu:서버' → 전체 ID. 모양이 틀리면 null */
export function fullId(input: string, me: string): string | null {
  const v = input.trim().toLowerCase(), id = v.startsWith('@') ? v : `@${v}:${me.slice(me.indexOf(':') + 1)}`;
  return /^@[a-z0-9._=\/+-]+:[a-z0-9.-]+(:\d+)?$/.test(id) ? id : null;
}

/** 비밀번호를 보내도 되는 연결인지: HTTPS이거나 내 기기 */
export const safeTransport = (protocol: string, host: string): boolean => protocol === 'https:' || (protocol === 'http:' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(host));

export const MAX_FILE = 20_000_000;

export class MatrixClient {
  rooms: Rooms = new Map();
  ready = false;
  online = true;
  onChange: () => void = () => {};
  /** 내가 방장인 방에 누가 들어왔을 때 */
  onJoin: (r: Room, m: Msg) => void = () => {};
  /** 접속한 뒤 다른 사람이 보낸 새 글 (알림용) */
  onMessage: (room: Room, msg: Msg) => void = () => {};
  me: { name: string; avatar?: string; status?: string; extra?: unknown };
  onLogout: () => void = () => {};
  /** 방 기록에 남지 않는 신호 (통화·파일 연결) */
  onToDevice: (events: unknown[]) => void = () => {};
  /** 내가 글이나 공용 자료를 보낸 뒤 */
  onSent: (type: string, content: object, id?: string, room?: string) => void = () => {};
  /** 알림을 끈 방 */
  muted = new Set<string>();
  /** 내 계정 설정 (친구·책갈피·일정 등) */
  account = new Map<string, Record<string, unknown>>();
  /** 비밀 대화. 쓰는 사람에게만 나중에 받아 온다 */
  crypt: Crypt | null = null;
  openCrypt?: () => Promise<Crypt>;
  /** 전에 비밀 대화를 쓰던 기기면 참: 서버가 방의 암호화를 숨겨도 열쇠를 받아 둔다 */
  wantCrypt = false;
  cryptFail = '';
  private crypting?: Promise<Crypt>;
  readonly session: Session;
  private base: string;
  private since = '';
  private born = Date.now();
  private readSent = new Map<string, string>();
  private stopper = new AbortController();
  private typedAt = new Map<string, number>();
  private sentAt = new Map<string, number>();
  private scheduledSupport?: Promise<boolean>;

  constructor(session: Session, base = '') { this.session = session; this.base = base; this.me = { name: session.userId.slice(1).split(':')[0]! }; }

  static async login(user: string, password: string, base = '', device_id?: string): Promise<Session> {
    const r = await request<{ user_id?: unknown; access_token?: unknown; device_id?: unknown }>(base, 'POST', '/login', undefined, {
      type: 'm.login.password', identifier: { type: 'm.id.user', user }, password, device_id, initial_device_display_name: '까까바톡 웹' });
    return loginSession(r);
  }

  static async loginToken(token: string, base = '', device_id?: string): Promise<Session> {
    const r = await request<{ user_id?: unknown; access_token?: unknown; device_id?: unknown }>(base, 'POST', '/login', undefined,
      { type: 'm.login.token', token, device_id, initial_device_display_name: '까까바톡 웹' });
    return loginSession(r);
  }

  call<T>(method: string, path: string, body?: unknown, signal?: AbortSignal) { return request<T>(this.base, method, path, this.session.token, body, signal); }

  openId() {
    return this.call<{ access_token: string; token_type: string; matrix_server_name: string; expires_in: number }>('POST', `/user/${encodeURIComponent(this.session.userId)}/openid/request_token`, {});
  }

  /** 새 소식을 계속 받는다. 끊기면 3초 뒤 같은 자리부터 다시 */
  async start() {
    const signal = this.stopper.signal;
    const filter = encodeURIComponent(JSON.stringify({ presence: { types: [] }, room: { timeline: { limit: 50 }, ephemeral: { types: ['m.receipt', 'm.typing'] } } }));
    while (!signal.aborted) {
      try {
        const res = await this.call<SyncRes>('GET', `/sync?filter=${filter}&timeout=${this.since ? 25_000 : 0}${this.since ? `&since=${encodeURIComponent(this.since)}` : ''}`, undefined, signal);
        const known = new Set([...this.rooms.values()].filter((r) => !r.invite).map((r) => r.id)); // 방금 들어온 방의 지난 글은 알리지 않는다
        const seen = new Map([...this.rooms].map(([id, room]) => [id, new Set(room.msgs.map((m) => m.id))])), joined = new Set([...this.rooms.values()].flatMap((r) => (r.notes ?? []).map((m) => m.id)));
        applySync(this.rooms, res);
        const asked = askedList(this.session.userId); for (const id of Object.keys(res.rooms?.invite ?? {})) if (asked.includes(id)) { saveAsked(this.session.userId, asked.filter((x) => x !== id)); void this.join(id).catch(() => {}); }
        for (const id of known) { const r = this.rooms.get(id), pl = r && stateOf(r, 'm.room.power_levels').users as Record<string, unknown> | undefined; if (r && Number(pl?.[this.session.userId] ?? 0) >= 100) for (const m of r.notes ?? []) if ((m.note?.kind === 'join' || m.note?.kind === 'knock') && m.ts >= this.born && !joined.has(m.id)) this.onJoin(r, m); }
        const early = !!this.crypt; if (early) await this.secret(res);
        for (const e of res.account_data?.events ?? []) this.account.set(e.type, e.content);
        for (const e of res.account_data?.events ?? []) if (e.type === 'm.push_rules') {
          const rules = (e.content.global as { override?: { rule_id: string; enabled?: boolean; actions?: unknown[] }[] } | undefined)?.override ?? [];
          this.muted = new Set(rules.filter((r) => r.rule_id.startsWith('!') && r.enabled !== false && !r.actions?.includes('notify')).map((r) => r.rule_id));
        }
        // 새 소식이 없으면 다시 그리지 않는다: 누르려던 버튼·포커스가 바뀌지 않게
        const changed = !this.ready || !this.online || !!res.account_data?.events?.length || Object.values(res.rooms ?? {}).some((x) => Object.keys(x ?? {}).length > 0);
        this.since = res.next_batch; this.ready = true; this.online = true;
        if (changed) this.onChange();
        if (!early && await this.secret(res)) this.onChange();
        if (res.to_device?.events?.length) this.onToDevice(res.to_device.events);
        for (const [id, j] of Object.entries(res.rooms?.join ?? {})) if (known.has(id)) for (const e of j.timeline?.events ?? []) {
          const room = this.rooms.get(id)!, m = (e.type === 'm.room.message' || e.type === 'm.room.encrypted' || e.type === POLL_START) && e.sender !== this.session.userId && room.msgs.find((x) => x.id === e.event_id);
          if (m && m.ts >= this.born /* 바로 다시 열면 서버가 보관한 옛 응답이 와서 이미 본 글이 또 새 글로 온다 */ && (isChat(room) || kindOf(room) === 'shop' || m.mentions?.includes(this.session.userId)) && !m.deleted && !m.locked && m.content?.['com.kkakkabatalk.silent'] !== true && !seen.get(id)?.has(m.id)) { seen.get(id)?.add(m.id); this.onMessage(room, m); }
        }
      } catch (e) {
        if (signal.aborted) return;
        if (e instanceof MatrixError && e.status === 401) { this.stop(); this.onLogout(); return; }
        this.online = false; this.onChange();
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  }
  /** 비밀 대화 부품을 한 번만 켠다 */
  ensureCrypt(): Promise<Crypt> {
    return this.crypting ??= (async () => {
      try {
        if (!this.openCrypt) throw new MatrixError(0, 'ENCRYPTED', '이 브라우저에서는 비밀 대화를 쓸 수 없어요.');
        const x = await this.openCrypt(); if (this.stopper.signal.aborted) { x.close(); throw new Error('stopped'); }
        this.cryptFail = ''; return this.crypt = x;
      } catch (e) { this.cryptFail = e instanceof MatrixError ? e.message : '비밀 대화를 켜지 못했어요. 새로고침해 주세요.'; throw e; }
    })();
  }
  /** 받은 열쇠를 챙기고 열 수 있게 된 글을 연다. 실패해도 다른 대화는 계속된다 */
  private async secret(res: SyncRes): Promise<boolean> {
    const was = this.cryptFail;
    if (!this.wantCrypt && ![...this.rooms.values()].some((r) => r.encrypted)) return false;
    try {
      const fresh = await (await this.ensureCrypt()).sync(res);
      for (const r of this.rooms.values()) if (r.encrypted && (fresh.has(r.id) || res.rooms?.join?.[r.id])) await this.unlock(r);
    } catch (e) { if (this.crypt) { console.error(e); this.crypt.close(); this.crypt = null; this.cryptFail = '비밀 대화를 켜지 못했어요. 새로고침해 주세요.'; } }
    return !!this.crypt || was !== this.cryptFail;
  }
  /** 잠긴 글을 열어 같은 자리에 놓는다 */
  async unlock(room: Room) {
    for (const m of room.msgs.filter((x) => x.locked)) {
      const e = { type: 'm.room.encrypted', event_id: m.id, sender: m.sender, origin_server_ts: m.ts, content: m.content ?? {} };
      const d = await this.crypt?.decrypt(room.id, e), at = room.msgs.indexOf(m); if (!d || at < 0) continue;
      room.msgs.splice(at, 1); const n = room.msgs.length;
      applyEvent(room, { ...e, type: d.type, content: d.content }, true);
      if (room.msgs.length > n) room.msgs.splice(at, 0, ...room.msgs.splice(n));
    }
  }
  stop() { this.stopper.abort(); this.crypt?.close(); this.crypt = null; }
  /** 방 일정·앨범에 내 것을 올리거나(v) 내린다(null). 남의 것을 내릴 때는 관리자 가림 목록에 넣는다 */
  async setShared(r: Room, type: string, id: string, v: object | null, by = this.session.userId) {
    if (by !== this.session.userId) {
      const old = stateOf(r, HIDDEN).ids, ids = Array.isArray(old) ? old.slice(-499) : [];
      return this.setState(r.id, HIDDEN, { ids: [...ids, `${by}|${id}`] });
    }
    const items = { ...(stateOf(r, type, by).items as Record<string, unknown> | undefined) };
    if (v) { items[id] = { ...v, at: Date.now() }; if (Object.keys(items).length > maxOf(type)) throw new MatrixError(0, 'TOO_MANY', `한 방에 한 사람이 ${maxOf(type)}개까지 올릴 수 있어요. 지난 것을 지우고 다시 올려 주세요.`); } else delete items[id];
    await this.setState(r.id, type, { items }, by);
    r.state.set(`${type}|${by}`, { event_id: r.state.get(`${type}|${by}`)?.event_id ?? `$local-${Date.now()}`, sender: by, type, origin_server_ts: Date.now(), content: { items } }); // 소식이 오기 전에 이어서 올려도 앞의 것이 사라지지 않게
    if (v) this.onSent(type, v);
  }

  /** txn이 같으면 서버가 한 번만 저장한다 (다시 보내기 안전) */
  send(roomId: string, body: string, txn: string, replyTo?: string, members: readonly Member[] = [], thread?: string, extra: Record<string, unknown> = {}) {
    const c = toContent(body, members, this.session.userId);
    return this.post(roomId, { ...(c['m.mentions'].user_ids.length ? c : { msgtype: 'm.text', body }), ...extra, ...(replyTo ? { 'm.relates_to': { ...(thread && { rel_type: 'm.thread', event_id: thread, is_falling_back: true }), 'm.in_reply_to': { event_id: replyTo } } } : {}) }, txn);
  }
  edit(roomId: string, original: Msg, body: string, txn: string, extra: Record<string, unknown> = {}) {
    if (original.sender !== this.session.userId || original.deleted || original.poll || original.image || original.file) throw new MatrixError(0, 'BAD_EDIT', '수정할 수 없는 메시지예요.');
    return this.post(roomId, { msgtype: 'm.text', body: `* ${body}`, 'm.new_content': { msgtype: 'm.text', body, ...extra }, 'm.relates_to': { rel_type: 'm.replace', event_id: original.id } }, txn);
  }
  private ensureWritable(roomId: string) {
    if (this.rooms.get(roomId)?.encrypted && !this.crypt) throw new MatrixError(0, 'ENCRYPTED', this.cryptFail || '암호화된 방이에요. 비밀 대화를 켜는 중이니 잠시 뒤에 보내 주세요.');
  }
  private post(roomId: string, content: Record<string, unknown>, txn: string) { return this.event(roomId, 'm.room.message', content, txn); }
  /** 글·공감·투표를 보낸다 */
  async event(roomId: string, type: string, content: object, txn: string) {
    this.ensureWritable(roomId);
    if (this.crypt && !this.rooms.get(roomId)?.encrypted && await this.crypt.wasSecret(roomId)) throw new MatrixError(0, 'ENCRYPTED', '암호화된 방이었는데 서버가 아니라고 해요. 내용이 새지 않게 보내지 않았어요.');
    const r = this.rooms.get(roomId), me = this.session.userId, before = this.sentAt.get(roomId) ?? 0;
    if (r && type === 'm.room.message') { // 천천히 모드는 글에만. 공감·투표는 바로 보낸다
      const { slowWait, SLOW, SLOW_CHOICES } = await import('./kit/world.ts');
      const pl = stateOf(r, 'm.room.power_levels'), users = pl.users as Record<string, unknown> | undefined;
      const power = typeof users?.[me] === 'number' ? users[me] as number : typeof pl.users_default === 'number' ? pl.users_default : 0;
      const seconds = stateOf(r, SLOW).seconds;
      const last = Math.max(this.sentAt.get(roomId) ?? 0, ...r.msgs.filter((m) => m.sender === me).map((m) => m.ts));
      if (typeof seconds === 'number' && SLOW_CHOICES.some((s) => s === seconds) && slowWait(seconds, last, power, Date.now())) throw new MatrixError(0, 'SLOW', '천천히 모드예요. 잠시 뒤에 보내 주세요.');
      this.sentAt.set(roomId, Date.now()); void this.typing(roomId, false).catch(() => {});
    }
    try { const lock = r?.encrypted ? await this.crypt!.encrypt(r, type, content) : null, id = (await this.call<{ event_id: string }>('PUT', `/rooms/${encodeURIComponent(roomId)}/send/${lock ? 'm.room.encrypted' : type}/${encodeURIComponent(txn)}`, lock ?? content)).event_id; this.onSent(type, content, id, roomId); return id; }
    catch (e) { this.sentAt.set(roomId, before); throw e; }
  }
  async typing(roomId: string, on: boolean, now = Date.now()) {
    this.ensureWritable(roomId);
    if (on ? now - (this.typedAt.get(roomId) ?? -Infinity) < 4000 : !this.typedAt.has(roomId)) return;
    if (on) this.typedAt.set(roomId, now); else this.typedAt.delete(roomId); // 끄는 것은 늦추지 않는다
    await this.call('PUT', `/rooms/${encodeURIComponent(roomId)}/typing/${encodeURIComponent(this.session.userId)}`, { typing: on, timeout: 8000 });
  }
  supportsSchedule() {
    return this.scheduledSupport ??= fetch(`${this.base}/_matrix/client/versions`, { signal: AbortSignal.timeout(15000) })
      .then(readJson).then((v) => (v as { unstable_features?: Record<string, unknown> }).unstable_features?.['org.matrix.msc4140'] === true).catch(() => false);
  }
  private delayMax?: Promise<number>;
  /** 서버가 예약을 맡아 주는 가장 긴 시간(ms). 알려 주지 않는 서버는 24시간 */
  scheduleLimit() {
    return this.delayMax ??= this.call<{ capabilities?: Record<string, { max_delay_ms?: unknown } | undefined> }>('GET', '/capabilities').then((v) => { const n = v.capabilities?.['org.matrix.msc4140.delayed_events']?.max_delay_ms; return typeof n === 'number' && n >= 60_000 ? n : 86_400_000; }).catch(() => { this.delayMax = undefined; return 86_400_000; });
  }
  async schedule(roomId: string, content: Record<string, unknown>, txn: string, at: number) {
    if (this.rooms.get(roomId)?.encrypted) throw new MatrixError(0, 'ENCRYPTED', '암호화된 방에서는 예약할 수 없어요.'); // 서버가 글을 맡아 두어야 하는 기능
    if (!await this.supportsSchedule()) throw new MatrixError(0, 'UNSUPPORTED', '이 서버는 예약 전송을 지원하지 않아요.');
    const { scheduleRequest } = await import('./kit/schedule.ts');
    const req = scheduleRequest(roomId, txn, content, at, Date.now(), await this.scheduleLimit());
    if ('error' in req) throw new MatrixError(0, 'BAD_SCHEDULE', req.error);
    const result = await this.call<{ delay_id?: unknown }>(req.method, req.path.slice('/_matrix/client/v3'.length), req.body);
    if (typeof result.delay_id !== 'string') throw new MatrixError(0, 'BAD_SCHEDULE', '예약 접수를 확인하지 못했어요. 중복 예약 전에 서버를 확인해 주세요.');
    return result.delay_id;
  }
  async enableSilentRule() {
    const { silentPushRule } = await import('./kit/world.ts');
    await this.call('PUT', `/pushrules/global/override/${silentPushRule.rule_id}`, { actions: silentPushRule.actions, conditions: silentPushRule.conditions });
  }
  /** 내보내고 다시 못 들어오게 한다. 초대 링크·코드로도 못 들어온다 */
  ban(roomId: string, user: string, reason?: string) { this.ensureWritable(roomId); return this.call('POST', `/rooms/${encodeURIComponent(roomId)}/ban`, reason ? { user_id: user, reason } : { user_id: user }); }
  unban(roomId: string, user: string) { this.ensureWritable(roomId); return this.call('POST', `/rooms/${encodeURIComponent(roomId)}/unban`, { user_id: user }); }
  kick(roomId: string, user: string) { this.ensureWritable(roomId); return this.call('POST', `/rooms/${encodeURIComponent(roomId)}/kick`, { user_id: user }); }
  /** 만들기 요청(kit/·app/ 부품이 준 모양)을 보내고 방 주소를 돌려준다 */
  async create(body: object): Promise<string> {
    const b = body as { creation_content?: object; initial_state?: { type: string; content: Record<string, unknown> }[] }, kind = b.initial_state?.find((x) => x.type === KIND)?.content.kind;
    if (kind) body = { ...body, creation_content: { ...b.creation_content, [KIND]: kind } };
    return (await this.call<{ room_id: string }>('POST', '/createRoom', { room_version: ROOM, ...body })).room_id;
  }
  async setState(roomId: string, type: string, content: object, key = '') {
    if (type.startsWith('com.kkakkabatalk.') && this.rooms.get(roomId)?.encrypted) throw new MatrixError(0, 'ENCRYPTED', '암호화된 방에서는 쓸 수 없는 기능이에요.'); // 방 상태는 잠기지 않아 서버가 볼 수 있다
    return this.call<{ event_id: string }>('PUT', `/rooms/${encodeURIComponent(roomId)}/state/${type}/${encodeURIComponent(key)}`, content);
  }
  /** 내 계정 설정 저장. roomId를 주면 그 방에 대한 내 설정 */
  async setAccount(type: string, content: Record<string, unknown>, roomId?: string) {
    await this.call('PUT', `/user/${encodeURIComponent(this.session.userId)}/${roomId ? `rooms/${encodeURIComponent(roomId)}/` : ''}account_data/${type}`, content);
    if (roomId) this.rooms.get(roomId)?.mine.set(type, content); else this.account.set(type, content);
    this.onChange();
  }
  setPinned(roomId: string, content: { pinned: string[] }) { return this.call('PUT', `/rooms/${encodeURIComponent(roomId)}/state/m.room.pinned_events/`, content); }
  report(roomId: string, eventId: string, body: object) { return this.call('POST', `/rooms/${encodeURIComponent(roomId)}/report/${encodeURIComponent(eventId)}`, body); }
  /** 방 폴더. 톡 서버는 태그를 account_data가 아니라 이 주소로만 받는다 */
  async setTag(roomId: string, tag: string, on: boolean) {
    await this.call(on ? 'PUT' : 'DELETE', `/user/${encodeURIComponent(this.session.userId)}/rooms/${encodeURIComponent(roomId)}/tags/${encodeURIComponent(tag)}`, on ? {} : undefined);
    const mine = this.rooms.get(roomId)?.mine, tags = { ...(mine?.get('m.tag')?.tags as object | undefined) } as Record<string, unknown>;
    if (on) tags[tag] = {}; else delete tags[tag];
    mine?.set('m.tag', { tags }); this.onChange();
  }
  setFav(roomId: string, on: boolean) { const { tag, content } = pinTag(); return this.call(on ? 'PUT' : 'DELETE', `/user/${encodeURIComponent(this.session.userId)}/rooms/${encodeURIComponent(roomId)}/tags/${tag}`, on ? content : undefined); }
  setMuted(roomId: string, on: boolean) { return this.call(on ? 'PUT' : 'DELETE', `/pushrules/global/override/${encodeURIComponent(roomId)}`, on ? muteRule(roomId) : undefined); }
  /** 내 글을 모두에게서 지운다. 사진·파일이 붙은 대화 글은 talk/unsend.ts가 원본부터 지운다 */
  remove(roomId: string, eventId: string, txn: string) { return this.call('PUT', `/rooms/${encodeURIComponent(roomId)}/redact/${encodeURIComponent(eventId)}/${encodeURIComponent(txn)}`, {}); }
  /** 앞의 대화 50개를 더 받는다 */
  async older(room: Room) {
    const from = room.prev; if (!from) return;
    const res = await this.call<{ chunk: Ev[]; end?: string }>('GET', `/rooms/${encodeURIComponent(room.id)}/messages?dir=b&limit=50&from=${encodeURIComponent(from)}`);
    const past: Room = { ...room, msgs: [], extra: [] }; // 옛 이름·입장 기록이 지금 상태를 덮지 않게 글만 반영한다
    for (const e of [...res.chunk].reverse()) if (e.state_key === undefined && (/^m\.room\.(message|encrypted|redaction)$/.test(e.type) || EXTRA.test(e.type))) applyEvent(past, e);
    await this.unlock(past);
    if (room.prev !== from) return; // 기다리는 사이 방을 새로 받았으면 버린다
    room.msgs = [...past.msgs.filter((m) => !room.msgs.some((x) => x.id === m.id)), ...room.msgs];
    room.extra = [...past.extra.filter((x) => !room.extra.some((y) => y.event_id === x.event_id)), ...room.extra];
    room.prev = res.end ?? '';
    this.onChange();
  }
  /** 누구나 볼 수 있는 프로필. 상태 메시지는 Matrix 1.16 추가 칸이라 옛 서버에는 없을 수 있다 */
  async profile(user: string): Promise<{ name: string; avatar?: string; status: string; extra?: unknown }> {
    const p = await this.call<Record<string, unknown>>('GET', `/profile/${encodeURIComponent(user)}`);
    return { name: str(p.displayname), avatar: str(p.avatar_url) || undefined, status: publicStatus(p[PUBLIC_PROFILE], str(p[STATUS]).slice(0, 60)), extra: p[PUBLIC_PROFILE] };
  }
  async setProfileExtra(content: Record<string, unknown>) { await this.call('PUT', `/profile/${encodeURIComponent(this.session.userId)}/${PUBLIC_PROFILE}`, { [PUBLIC_PROFILE]: content }); await this.loadMe(); }
  async setStatus(text: string) { await this.call('PUT', `/profile/${encodeURIComponent(this.session.userId)}/${STATUS}`, { [STATUS]: text }); await this.loadMe(); }
  async loadMe() {
    const p = await this.profile(this.session.userId);
    this.me = { name: p.name || this.session.userId.slice(1).split(':')[0]!, avatar: p.avatar, status: p.status, extra: p.extra }; this.onChange();
  }
  async setName(displayname: string) { if (noName(this.session.userId, displayname)) throw new Error('자동으로 붙은 이름이나 아이디는 이름으로 쓸 수 없어요. 친구가 알아볼 이름을 적어 주세요.'); await this.call('PUT', `/profile/${encodeURIComponent(this.session.userId)}/displayname`, { displayname }); await this.loadMe(); this.rewear(); }
  async setAvatar(jpeg: Blob) { await this.call('PUT', `/profile/${encodeURIComponent(this.session.userId)}/avatar_url`, { avatar_url: await this.upload(jpeg, 'profile.jpg') }); await this.loadMe(); this.rewear(); }
  /** 톡 서버가 바꾼 프로필을 모든 방에 다시 적으므로, 문의 방은 잠시 뒤 가게 이름으로 다시 맞춘다 */
  private rewear() { for (const ms of [5_000, 30_000]) setTimeout(() => void import('./shop-chat.ts').then((x) => x.rewearAll(this)).catch(() => {}), ms); }
  invite(roomId: string, user: string) { return this.call('POST', `/rooms/${encodeURIComponent(roomId)}/invite`, { user_id: user }); }
  /** quiet: 읽었다는 것을 상대에게 알리지 않고 내 쪽만 읽음으로 둔다(친구가 아닌 사람의 첫 대화) */
  read(room: Room, quiet = false) {
    if (room.mine.get('m.marked_unread')?.unread === true) { room.mine.set('m.marked_unread', { unread: false }); void this.setAccount('m.marked_unread', { unread: false }, room.id).catch(() => {}); }
    const last = room.msgs.at(-1);
    const key = (last?.id ?? '') + (quiet ? '~' : '');
    if (!last || this.readSent.get(room.id) === key) return Promise.resolve();
    this.readSent.set(room.id, key); room.reads[this.session.userId] = Math.max(room.reads[this.session.userId] ?? 0, last.ts); // 같은 글에 두 번 보내지 않는다 (읽음 소식 → 다시 그리기 → 읽음 …이 돌지 않게)
    return this.call('POST', `/rooms/${encodeURIComponent(room.id)}/receipt/${quiet ? 'm.read.private' : 'm.read'}/${encodeURIComponent(last.id)}`, {}).catch((e: unknown) => { if (this.readSent.get(room.id) === key) this.readSent.delete(room.id); throw e; });
  }
  /** 사람들의 모든 기기에 신호를 보낸다 (방 기록에 남지 않는다) */
  toDevice(type: string, users: readonly string[], content: object) {
    const txn = `kkb${Date.now()}.${Math.random().toString(36).slice(2)}`;
    return this.call('PUT', `/sendToDevice/${encodeURIComponent(type)}/${txn}`, { messages: Object.fromEntries(users.map((u) => [u, { '*': content }])) });
  }
  /** 통화 중계 서버의 짧은 계정 */
  turn() { return this.call<{ username: string; password: string; uris: string[] }>('GET', '/voip/turnServer'); }
  join(roomId: string) { return this.call('POST', `/join/${encodeURIComponent(roomId)}`, {}); }
  leave(roomId: string) { return this.call('POST', `/rooms/${encodeURIComponent(roomId)}/leave`, {}); }
  /** 둘만 있는 방이 있으면 그 방, 받은 초대가 있으면 수락, 없으면 새로 만든다 */
  async openDm(peer: string): Promise<string> {
    const me = this.session.userId;
    const found = [...this.rooms.values()].filter((r) => { const o = others(r, me); return !r.title && !r.encrypted && o.length === 1 && o[0] === peer; }).sort((a, b) => Number(a.invite) - Number(b.invite))[0];
    if (found?.invite) { await this.join(found.id); return found.id; }
    if (found) return twins(this.rooms, found, me)[0]!.id;
    return (await this.call<{ room_id: string }>('POST', '/createRoom', { room_version: ROOM, preset: 'private_chat', is_direct: true, invite: [peer], power_level_content_override: DM })).room_id;
  }
  /** 매장 톡: 가게(쇼핑몰 가게는 mall:아이디)마다 따로 여는 문의 방. 이름이 있어 개인 1:1 방과 섞이지 않고, 가게 표시는 shop-chat.ts가 주인을 확인한 뒤에만 한다 */
  async openShopChat(shop: { id: string; name: string; face: string; owner: string; ticket?: string }): Promise<string> {
    const me = this.session.userId, live = (r: Room, u: string) => r.members[u]?.membership === 'join' || r.members[u]?.membership === 'invite';
    // 내가 만들었고 남은 사람이 나와 사장님 둘뿐인 방만 다시 쓴다(남이 사장님을 불러 만든 방으로 문의가 가지 않게)
    const found = [...this.rooms.values()].find((r) => kindOf(r) === 'shopchat' && str(stateOf(r, SHOPCHAT).shop) === shop.id && r.state.get('m.room.create|')?.sender === me && r.members[me]?.membership === 'join' && live(r, shop.owner)
      && Object.keys(r.members).filter((u) => live(r, u)).length === 2);
    if (found && shop.ticket && str(stateOf(found, SHOPCHAT).ticket) !== shop.ticket) await this.setState(found.id, SHOPCHAT, { shop: shop.id, ticket: shop.ticket }); // 예전 방은 새 서명표로 바꿔 둔다
    if (found) return found.id;
    return (await this.call<{ room_id: string }>('POST', '/createRoom', { room_version: ROOM, preset: 'private_chat', name: shop.name.slice(0, 40), invite: [shop.owner], creation_content: { [KIND]: 'shopchat' },
      initial_state: [{ type: SHOPCHAT, state_key: '', content: { shop: shop.id, ...(shop.ticket && { ticket: shop.ticket }) } }, ...(shop.face ? [{ type: 'm.room.avatar', state_key: '', content: { url: shop.face } }] : [])], power_level_content_override: DM })).room_id;
  }
  /** 방장이 받아 줘야 들어가는 방에 신청한다 */
  knock(id: string) { return this.call('POST', `/knock/${encodeURIComponent(id)}`, {}); }
  /** 방금 만든 방이 목록에 올 때까지 잠깐 기다린다. 톡 서버는 방을 나눠서 주고 이름이 맨 뒤에 온다 */
  async seen(id: string): Promise<Room | undefined> { for (let i = 0; i < 40 && !this.rooms.get(id)?.title; i++) await new Promise((ok) => setTimeout(ok, 250)); return this.rooms.get(id); }
  async openGroup(name: string, invite: string[]): Promise<string> {
    return (await this.call<{ room_id: string }>('POST', '/createRoom', { room_version: ROOM, preset: 'private_chat', name, invite, initial_state: name ? [{ type: GROUP, state_key: '', content: { v: 1 } }] : [], power_level_content_override: SHARED })).room_id;
  }
  /** 비밀 대화방이면 올리기 전에 잠근다 */
  private async put(roomId: string, data: Blob, name: string): Promise<{ url: string } | { file: object }> {
    if (!this.rooms.get(roomId)?.encrypted) return { url: await this.upload(data, name) };
    const x = this.crypt!.lock(new Uint8Array(await data.arrayBuffer()));
    return { file: { ...x.info, url: await this.upload(new Blob([x.data]), 'secret') } };
  }
  /** JPEG 사진(스티커는 PNG)을 올리고 방에 보낸다 */
  async sendImage(roomId: string, jpeg: Blob, w: number, h: number, txn: string, extra: Record<string, unknown> = {}) {
    this.ensureWritable(roomId);
    if (jpeg.size > MAX_FILE) throw new MatrixError(0, 'BAD_MEDIA', '파일은 20MB까지 보낼 수 있어요.');
    const mimetype = jpeg.type || 'image/jpeg', name = mediaName(mimetype);
    await this.post(roomId, { msgtype: 'm.image', body: name, ...await this.put(roomId, jpeg, name), info: { mimetype, size: jpeg.size, w, h }, ...extra }, txn);
  }
  async sendFile(roomId: string, file: File, txn: string, extra: Record<string, unknown> = {}) {
    this.ensureWritable(roomId);
    if (file.size > MAX_FILE) throw new MatrixError(0, 'BAD_MEDIA', '파일은 20MB까지 보낼 수 있어요.');
    const mimetype = file.type || 'application/octet-stream';
    const name = isMedia(mimetype) ? mediaName(mimetype) : file.name; // 사진·영상·음성은 규칙 이름, 문서는 원래 이름
    await this.post(roomId, { msgtype: mediaKind(mimetype) === 'video' ? 'm.video' : 'm.file', body: name, filename: name, ...await this.put(roomId, file, name), info: { mimetype, size: file.size }, ...extra }, txn);
  }
  /** 올리는 정도(0~1)를 알려 주는 올리기. 취소는 signal로 */
  uploadProgress(data: Blob, name: string, on: (k: number) => void, signal?: AbortSignal): Promise<string> {
    return new Promise((ok, no) => {
      const x = new XMLHttpRequest(); x.open('POST', `${this.base}/_matrix/media/v3/upload?filename=${encodeURIComponent(name)}`); x.timeout = 600_000;
      x.setRequestHeader('Authorization', `Bearer ${this.session.token}`); x.setRequestHeader('Content-Type', data.type || 'application/octet-stream');
      x.upload.onprogress = (e) => { if (e.lengthComputable) on(e.loaded / e.total); };
      const fail = () => no(new MatrixError(0, 'BAD_MEDIA', '파일을 올리지 못했어요. 다시 시도해 주세요.'));
      x.onerror = fail; x.ontimeout = fail; x.onabort = () => no(new DOMException('취소했어요.', 'AbortError'));
      x.onload = () => { let uri: unknown; try { uri = (JSON.parse(x.responseText) as { content_uri?: unknown }).content_uri; } catch { /* 아래에서 실패로 */ } if (x.status >= 200 && x.status < 300 && MXC.test(str(uri))) ok(str(uri)); else fail(); };
      signal?.addEventListener('abort', () => x.abort(), { once: true }); x.send(data);
    });
  }
  async upload(data: Blob, name: string): Promise<string> {
    const res = await fetch(`${this.base}/_matrix/media/v3/upload?filename=${encodeURIComponent(name)}`, { method: 'POST', redirect: 'error', headers: { Authorization: `Bearer ${this.session.token}`, 'Content-Type': data.type || 'application/octet-stream' }, body: data, signal: AbortSignal.timeout(120_000) });
    const uri = (await readJson(res) as { content_uri?: unknown }).content_uri;
    if (!MXC.test(str(uri))) throw new MatrixError(0, 'BAD_MEDIA', '파일을 올리지 못했어요. 다시 시도해 주세요.');
    return str(uri);
  }
  /** 화면에 그려도 안전한 형식의 사진만 돌려준다 */
  async image(mxc: string): Promise<Blob> {
    const b = await this.media(mxc);
    if (!/^image\/(jpeg|png|webp|gif)\b/.test(b.type)) throw new MatrixError(0, 'BAD_MEDIA', '볼 수 없는 사진이에요.');
    return b;
  }
  /** 로그인한 사람만 받을 수 있는 사진·파일 */
  async media(mxc: string): Promise<Blob> {
    const [at = '', lock] = mxc.split('#');
    if (lock) {
      const { type, ...info } = JSON.parse(decodeURIComponent(lock)) as { type: string }, data = new Uint8Array(await (await this.media(at)).arrayBuffer());
      return new Blob([(await this.ensureCrypt()).unlock(data, info)], { type }); // 내용이 바뀌었으면 여기서 실패한다
    }
    const m = MXC.exec(at); if (!m) throw new MatrixError(0, 'BAD_MEDIA', '사진 주소가 잘못됐어요.');
    const res = await fetch(`${this.base}/_matrix/client/v1/media/download/${encodeURIComponent(m[1]!)}/${m[2]}`, { redirect: 'error', headers: { Authorization: `Bearer ${this.session.token}` }, signal: AbortSignal.timeout(120_000) });
    if (!res.ok) await readJson(res);
    if (Number(res.headers.get('content-length') ?? 0) > MAX_FILE) throw new MatrixError(0, 'BAD_MEDIA', '파일이 너무 커요.');
    if (!res.body) return new Blob([], { type: res.headers.get('content-type') ?? '' });
    const reader = res.body.getReader();
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_FILE) {
          await reader.cancel().catch(() => {});
          throw new MatrixError(0, 'BAD_MEDIA', '파일이 너무 커요.');
        }
        chunks.push(new Uint8Array(value));
      }
    } finally { reader.releaseLock(); }
    return new Blob(chunks, { type: res.headers.get('content-type') ?? '' });
  }
  /** 톡 계정 없애기. 비밀번호를 한 번 더 확인하고, 되돌릴 수 없다. 비밀번호가 틀리면 M_FORBIDDEN */
  async deactivate(auth: { password: string } | { session: string }) {
    if ('password' in auth) { await this.confirmed('v3/account/deactivate', { erase: true }, auth.password, '탈퇴를 시작하지 못했어요. 다시 로그인한 뒤 시도해 주세요.', { erase: true }); return; }
    await readJson(await this.confirmPost('v3/account/deactivate', { erase: true, auth: { session: auth.session } }));
  }
  /** 탈퇴할 때 본인을 확인하는 방법. 비밀번호가 없는 간편 로그인 계정이면 새 창에서 다시 로그인할 주소를 준다 */
  async leaveWay(): Promise<{ password: true } | { session: string; url: string }> {
    const { session, flows } = await (await this.confirmPost('v3/account/deactivate', { erase: true })).json().catch(() => ({})) as { session?: unknown; flows?: { stages?: string[] }[] };
    const only = (s: string) => typeof session === 'string' && !!flows?.some((f) => f.stages?.length === 1 && f.stages[0] === s);
    if (only('m.login.password')) return { password: true };
    if (only('m.login.sso')) return { session: session as string, url: `${this.base}/_matrix/client/v3/auth/m.login.sso/fallback/web?session=${encodeURIComponent(session as string)}` };
    throw new Error('탈퇴를 시작하지 못했어요. 다시 로그인한 뒤 시도해 주세요.');
  }
  /** 톡 비밀번호 바꾸기. 이 기기만 남고 다른 기기는 모두 로그아웃된다 */
  async changePassword(old: string, next: string) {
    const body = { new_password: next, logout_devices: true };
    await this.confirmed('v3/account/password', body, old, '비밀번호가 있는 계정에서만 쓸 수 있어요. 간편 로그인은 그 서비스에서 비밀번호를 바꿔 주세요.', body);
  }
  /** 이 계정의 본인 확인 방법: 비밀번호가 있으면 'password', 간편 로그인으로만 가입했으면 'sso' */
  async reauthKind(): Promise<'password' | 'sso' | null> {
    const r = await this.confirmPost('v3/account/password', {}), { flows } = await r.json().catch(() => ({})) as { flows?: { stages?: string[] }[] };
    const one = (t: string) => flows?.some((f) => f.stages?.length === 1 && f.stages[0] === t);
    return r.status !== 401 ? null : one('m.login.password') ? 'password' : one('m.login.sso') ? 'sso' : null;
  }
  /** 간편 로그인 회원이 비밀번호를 정한다. 간편 로그인으로 본인을 다시 확인한 뒤에만 서버가 받는다(open: 확인 창을 열고 끝날 때까지 기다림) */
  async setPassword(next: string, open: (url: string) => Promise<void>) {
    const body = { new_password: next, logout_devices: false }, r = await this.confirmPost('v3/account/password', body);
    const { session, flows } = await r.json().catch(() => ({})) as { session?: unknown; flows?: { stages?: string[] }[] };
    if (r.status !== 401 || typeof session !== 'string' || !flows?.some((f) => f.stages?.length === 1 && f.stages[0] === 'm.login.sso')) throw new MatrixError(r.status, 'UNKNOWN', '본인 확인을 시작하지 못했어요. 다시 해 주세요.');
    await open(`${this.base}/_matrix/client/v3/auth/m.login.sso/fallback/web?session=${encodeURIComponent(session)}`);
    await readJson(await this.confirmPost('v3/account/password', { ...body, auth: { session } }));
  }
  /** 다른 기기에서 한 번만 쓰는 로그인 토큰 (QR로 PC 로그인) */
  async loginTokenFor(password: string): Promise<string> {
    return (await this.confirmed<{ login_token: string }>('v1/login/get_token', {}, password, '비밀번호가 있는 계정에서만 쓸 수 있어요. PC에서도 간편 로그인을 써 주세요.')).login_token;
  }
  async devices() { return (await this.call<{ devices?: Device[] }>('GET', '/devices')).devices ?? []; }
  /** 이 기기만 남기고 모두 로그아웃시킨다. 로그아웃시킨 수를 돌려준다 */
  async dropOthers(password: string, only?: string): Promise<number> {
    const mine = this.session.deviceId, ids = mine ? (await this.devices()).map((d) => d.device_id).filter((x) => x !== mine && (!only || x === only)) : [];
    if (ids.length) await this.confirmed('v3/delete_devices', { devices: ids }, password, '비밀번호가 있는 계정에서만 쓸 수 있어요.', { devices: ids }); return ids.length;
  }
  private confirmPost(path: string, data: unknown) {
    return fetch(`${this.base}/_matrix/client/${path}`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15_000), headers: { Authorization: `Bearer ${this.session.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  }
  /** 비밀번호를 한 번 더 묻는 요청 (Matrix UIA 두 단계) */
  private async confirmed<T>(path: string, body: Record<string, unknown>, password: string, refused: string, first: Record<string, unknown> = {}): Promise<T> {
    const ask = await this.confirmPost(path, first), { session, errcode, flows } = await ask.json().catch(() => ({})) as { session?: unknown; errcode?: string; flows?: { stages?: string[] }[] };
    if (ask.status !== 401 || typeof session !== 'string' || !flows?.some((f) => f.stages?.length === 1 && f.stages[0] === 'm.login.password')) throw new MatrixError(ask.status === 401 ? 0 : ask.status, errcode ?? 'UNKNOWN', refused);
    return await readJson(await this.confirmPost(path, { ...body, auth: { type: 'm.login.password', session, password, identifier: { type: 'm.id.user', user: this.session.userId } } })) as T;
  }
  async logout() { this.stop(); await this.call('POST', '/logout', {}); }
}

export async function request<T>(base: string, method: string, path: string, token?: string, body?: unknown, signal?: AbortSignal, tries = 6): Promise<T> {
  const res = await fetch(`${base}${path.startsWith('/_matrix/') ? '' : '/_matrix/client/v3'}${path}`, {
    method, redirect: 'error', signal: signal ?? AbortSignal.timeout(15_000), // 토큰이 다른 주소로 따라가지 않게
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 429 && token && tries > 1) { // 서버가 처리하기 전에 물린 것이라 다시 보내도 두 번 되지 않는다. 로그인은 다시 하지 않는다
    const ms = (await res.clone().json().catch(() => ({})) as { retry_after_ms?: unknown }).retry_after_ms;
    if (typeof ms === 'number' && ms >= 0 && ms <= 15_000) { await new Promise((ok) => setTimeout(ok, ms + 100)); signal?.throwIfAborted(); return request(base, method, path, token, body, signal, tries - 1); }
  }
  return await readJson(res) as T;
}
async function readJson(res: Response): Promise<unknown> {
  const data = await res.json().catch(() => ({})) as { errcode?: string; error?: string };
  if (!res.ok) throw new MatrixError(res.status, data.errcode ?? 'UNKNOWN', data.error ?? `HTTP ${res.status}`);
  return data;
}
