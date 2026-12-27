/**
 * 외국·중국 메신저에서 가져온 특별 기능 (모두 우리 디자인·이름으로).
 * 콕 찌르기(WeChat 拍一拍) · 꼭 확인(DingTalk DING) · 대화 불꽃(QQ 火花) · 메시지→할 일(DingTalk)
 * 한 번만 보기(WhatsApp) · 천천히 모드·조용히 보내기(Telegram) · 역할 이름표(Discord) · 내 소식 모아보기(카카오 알림 폴더)
 */
import { kitError } from './errors.ts';
import { relOf, bodyOf, type TEvent } from './event.ts';
import { NO_FORWARD } from './secure.ts';

/* 콕 찌르기(m.notice는 알림이 가지 않아 m.text와 멘션으로 보낸다): 상대 프로필을 두 번 톡 → "민수님이 지유님을 콕 찔렀어요" + 내가 정한 꼬리말 */
export const NUDGE = 'com.kkakkabatalk.nudge';
export const NUDGE_GAP_MS = 10_000;
export function nudgeContent(me: string, to: string, myName: string, toName: string, tail = '', lastAt = 0, now = Date.now()) {
  if (me === to && !tail) throw kitError('nudgeSelf', '나를 찌르려면 꼬리말을 정해 주세요');
  if (now - lastAt < NUDGE_GAP_MS) throw kitError('wait', '잠시 뒤에 다시 찔러 주세요');
  const t = tail.replace(/[\r\n]/g, ' ').trim().slice(0, 20);
  return { msgtype: 'm.text', 'm.mentions': { user_ids: [to] }, body: `👉 ${myName}님이 ${toName}님을 콕 찔렀어요${t ? ` ${t}` : ''}`, [NUDGE]: { to, tail: t } };
}

/* 꼭 확인: 중요한 메시지에 표시하고, 안 읽은 사람만 골라 다시 알림 (하루 3번까지) */
export const URGENT = 'com.kkakkabatalk.urgent';
export const urgentContent = <T extends Record<string, unknown>>(c: T, targets: readonly string[]) => {
  if (!targets.length || targets.length > 50) throw kitError('limit', '꼭 확인은 1~50명에게 보낼 수 있어요', { n: 50 });
  return { ...c, [URGENT]: { targets: [...new Set(targets)] }, 'm.mentions': { user_ids: [...new Set(targets)] } };
};
/** readAt: 사람별로 읽은 마지막 메시지 시각 */
export function urgentStatus(e: TEvent, readAt: ReadonlyMap<string, number>) {
  const u = e.content[URGENT] as { targets?: string[] } | undefined;
  const targets = Array.isArray(u?.targets) ? u.targets : [];
  const read = targets.filter((t) => (readAt.get(t) ?? 0) >= e.origin_server_ts);
  return { read, unread: targets.filter((t) => !read.includes(t)), done: targets.length > 0 && read.length === targets.length };
}
export const URGENT_REPEAT_MAX = 3;

/* 대화 불꽃: 둘이 서로 메시지를 주고받은 날이 이어지면 🔥 (하루라도 빠지면 0부터). 한국 시간 기준 */
const kstDay = (ms: number) => Math.floor((ms + 9 * 3_600_000) / 86_400_000);
export function chatStreak(events: readonly TEvent[], a: string, b: string, now: number) {
  const days = new Map<number, Set<string>>();
  for (const e of events) {
    if (e.type !== 'm.room.message' || (e.sender !== a && e.sender !== b)) continue;
    const d = kstDay(e.origin_server_ts);
    (days.get(d) ?? days.set(d, new Set()).get(d)!).add(e.sender);
  }
  const both = (d: number) => days.get(d)?.size === 2;
  const today = kstDay(now);
  let d = both(today) ? today : today - 1, n = 0;
  while (both(d)) { n++; d--; }
  return { days: n, todayDone: both(today), badge: n >= 100 ? '💎' : n >= 30 ? '🔥🔥' : n >= 3 ? '🔥' : '' };
}

/* 메시지 → 할 일: 내 계정 데이터 com.kkakkabatalk.todos */
export const TODOS = 'com.kkakkabatalk.todos';
export interface Todo { id: string; roomId: string; eventId: string; text: string; due?: number; done: boolean }
export function addTodo(list: readonly Todo[] | undefined, roomId: string, e: TEvent, due?: number): Todo[] {
  const cur = [...(list ?? [])];
  if (cur.some((t) => t.eventId === e.event_id)) return cur;
  const text = bodyOf(e).replace(/\s+/g, ' ').trim().slice(0, 100) || '(사진·파일)';
  return [{ id: e.event_id, roomId, eventId: e.event_id, text, due, done: false }, ...cur].slice(0, 300);
}
export const toggleTodo = (list: readonly Todo[], id: string) => list.map((t) => (t.id === id ? { ...t, done: !t.done } : t));
export const sortTodos = (list: readonly Todo[], now: number) => [...list].sort((x, y) =>
  Number(x.done) - Number(y.done) || Number((y.due ?? Infinity) < now) - Number((x.due ?? Infinity) < now) || (x.due ?? Infinity) - (y.due ?? Infinity));

/* 한 번만 보기: 사진·영상을 한 번 열면 닫히고, 전달·저장 막기 (화면 캡처는 앱 설정) */
export const VIEW_ONCE = 'com.kkakkabatalk.view_once';
export function viewOnce<T extends Record<string, unknown>>(c: T) {
  if (c.msgtype !== 'm.image' && c.msgtype !== 'm.video') throw kitError('viewOnceMedia', '사진·영상만 한 번만 보기로 보낼 수 있어요');
  return { ...c, body: '한 번만 볼 수 있는 사진·영상', [VIEW_ONCE]: true, [NO_FORWARD]: true };
}
export const VIEWED = 'com.kkakkabatalk.viewed'; // 내 계정 데이터: 연 이벤트 id 목록
export const canOpenOnce = (e: TEvent, me: string, viewed: readonly string[]) =>
  e.content[VIEW_ONCE] === true && e.sender !== me && !e.redacted && !viewed.includes(e.event_id);

/* 천천히 모드: 단체방에서 한 사람이 N초에 한 번만 (부방장 이상은 예외) */
export const SLOW = 'com.kkakkabatalk.slow_mode'; // 방 상태 { seconds }
export const SLOW_CHOICES = [0, 10, 30, 60, 300, 900] as const;
export function slowWait(seconds: number, myLastSentAt: number, myPower: number, now: number) {
  if (!seconds || myPower >= 50) return 0;
  return Math.max(0, myLastSentAt + seconds * 1000 - now);
}

/* 조용히 보내기: 받는 사람 폰이 울리지 않는다. 받는 쪽 푸시 규칙 한 번 넣어 둔다 */
export const SILENT = 'com.kkakkabatalk.silent';
export const silent = <T extends Record<string, unknown>>(c: T) => ({ ...c, [SILENT]: true });
export const silentPushRule = {
  rule_id: 'com.kkakkabatalk.silent', actions: [] as string[],
  conditions: [{ kind: 'event_property_is', key: 'content.com\\.kkakkabatalk\\.silent', value: true }],
};

/* 역할 이름표: 방 상태 com.kkakkabatalk.roles { users: { id: '총무' }, colors: { '총무': 'mint' } } */
export const ROLES = 'com.kkakkabatalk.roles';
export const ROLE_COLORS = ['lime', 'mint', 'sky', 'peach', 'violet', 'gray'] as const;
export function setRole(cur: unknown, user: string, role: string | null, color: (typeof ROLE_COLORS)[number] = 'gray') {
  const c = (cur && typeof cur === 'object' ? cur : {}) as { users?: Record<string, string>; colors?: Record<string, string> };
  const users = { ...(c.users ?? {}) }, colors = { ...(c.colors ?? {}) };
  if (role === null) delete users[user];
  else {
    const r = role.trim().slice(0, 10);
    if (!r) throw kitError('required', '역할 이름을 넣어 주세요');
    if (!users[user] && Object.keys(users).length >= 100) throw kitError('limit', '역할은 100명까지 줄 수 있어요', { n: 100 });
    users[user] = r; colors[r] = color;
  }
  const used = new Set(Object.values(users));
  for (const k of Object.keys(colors)) if (!used.has(k)) delete colors[k];
  return { users, colors };
}

/* 내 소식 모아보기: 내 메시지에 달린 공감·답장, 나를 부른 메시지 */
export type Activity = { kind: 'reaction' | 'reply' | 'mention'; from: string; eventId: string; target: string; at: number; key?: string };
export function myActivity(events: readonly TEvent[], me: string, since = 0, limit = 100): Activity[] {
  const mine = new Set(events.filter((e) => e.sender === me).map((e) => e.event_id));
  const out: Activity[] = [];
  for (const e of events) {
    if (e.sender === me || e.redacted || e.origin_server_ts < since) continue;
    const r = relOf(e);
    if (e.type === 'm.reaction' && r.rel_type === 'm.annotation' && r.key !== 'repost' && r.event_id && mine.has(r.event_id)) out.push({ kind: 'reaction', from: e.sender, eventId: e.event_id, target: r.event_id, at: e.origin_server_ts, key: r.key });
    else if (e.type === 'm.room.message') {
      const reply = (e.content['m.relates_to'] as { 'm.in_reply_to'?: { event_id?: string } } | undefined)?.['m.in_reply_to']?.event_id;
      if (reply && mine.has(reply)) out.push({ kind: 'reply', from: e.sender, eventId: e.event_id, target: reply, at: e.origin_server_ts });
      else if (((e.content['m.mentions'] as { user_ids?: string[] } | undefined)?.user_ids ?? []).includes(me)) out.push({ kind: 'mention', from: e.sender, eventId: e.event_id, target: e.event_id, at: e.origin_server_ts });
    }
  }
  return out.sort((a, b) => b.at - a.at).slice(0, limit);
}
