/**
 * 해외 메신저 기능 2차 (우리 디자인·이름으로):
 * LINE 메시지 취소·방 앨범·노트 · WeChat 포인트 봉투·흔들어 친구 찾기·미니 프로그램
 * Telegram 봇 인라인 검색·예약 음성 방송 · Snapchat 친구 지도·불꽃 복구
 * Discord 음성 대기방·등급 이름 색 · WhatsApp/Signal/Viber 공지 기간·캡처 알림·숨은 대화방
 * BeReal식 하루 한 번 동시 사진.
 * 돈은 다루지 않는다: 봉투는 포인트이고 똑같이 나눈다(무작위 금액은 확률형이라 쓰지 않음).
 */
import { kitError } from './errors.ts';
import { relOf, type TEvent } from './event.ts';

const KST = 9 * 3600_000, DAY = 86_400_000;
const kstDay = (ms: number) => Math.floor((ms + KST) / DAY);
const clean = (s: unknown, max: number) => (typeof s === 'string' ? s.normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : '').slice(0, max);

/* ── LINE: 메시지 취소 ── 24시간 안 내 메시지를 모두의 화면에서 지우고 "메시지를 취소했어요"만 남긴다.
 * 실제 지우기는 edit.ts canDeleteForAll + redact. 여기서는 남길 자리 표시 문구만 만든다. */
export const RECALLED = 'com.kkakkabatalk.recalled';
export const recallReason = () => ({ reason: RECALLED });
export const isRecalled = (e: TEvent) => !!e.redacted && (e.content as { reason?: unknown }).reason === RECALLED;

/* ── LINE: 방 앨범 ── 방 상태 com.kkakkabatalk.album (state_key = 올린 사람, items 안에 앨범 id). 사진은 mxc 주소만, 앨범당 300장 */
export const ALBUM = 'com.kkakkabatalk.album';
export const ALBUM_MAX = 300, ALBUMS_MAX = 100;
export interface Album { name: string; photos: string[]; cover?: string; by: string; at: number }
export function albumContent(prev: Partial<Album> | undefined, me: string, name: string, add: readonly string[] = [], remove: readonly string[] = [], now = Date.now()): Album {
  const n = clean(name, 30);
  if (!n) throw kitError('required', '앨범 이름을 넣어 주세요');
  if (add.some((u) => !/^mxc:\/\/[\w.-]+\/[\w-]+$/.test(u))) throw kitError('uploadOnly', '앱에 올린 사진만 넣을 수 있어요');
  const gone = new Set(remove);
  const photos = [...new Set([...(prev?.photos ?? []), ...add])].filter((u) => !gone.has(u));
  if (photos.length > ALBUM_MAX) throw kitError('limit', `앨범 한 개에 ${ALBUM_MAX}장까지예요`, { n: ALBUM_MAX });
  return { name: n, photos, cover: photos.includes(prev?.cover ?? '') ? prev!.cover : photos[0], by: prev?.by ?? me, at: now };
}

/* ── LINE: 방 노트 ── 오래 남길 글. m.room.message에 표시만 다르게 (msgtype com.kkakkabatalk.note), 2,000자 */
export const NOTE = 'com.kkakkabatalk.note';
export function noteContent(title: string, text: string) {
  const t = clean(title, 50), b = clean(text, 2_000);
  if (!t || !b) throw kitError('required', '제목과 내용을 넣어 주세요');
  return { msgtype: NOTE, body: `📝 ${t}\n${b}`, [NOTE]: { title: t } };
}
export const notesOf = (events: readonly TEvent[]) =>
  events.filter((e) => !e.redacted && e.content.msgtype === NOTE).sort((a, b) => b.origin_server_ts - a.origin_server_ts);

/* ── WeChat: 포인트 봉투 ── 단체방에 포인트를 넣고 N명이 똑같이 나눠 받는다. 실제 지급·한도 확인은 서버(Codex).
 * 한도는 포인트 선물과 같다: 한 번 100~1,000P, 하루 3,000P, 한 달 10,000P(보내는 사람), 받는 사람 하루 5,000P. */
export const ENVELOPE = 'com.kkakkabatalk.envelope';
export const ENVELOPE_OPEN = 'com.kkakkabatalk.envelope_open';
export const ENV = { min: 100, max: 1_000, people: [2, 20] as const, hours: 24 } as const;
export interface Envelope { id: string; total: number; count: number; each: number; memo: string; until: number }
export function envelopeContent(total: number, count: number, memo: string, id: string, now = Date.now()): { msgtype: string; body: string; [ENVELOPE]: Envelope } {
  if (!Number.isInteger(total) || total < ENV.min || total > ENV.max) throw kitError('invalid', `봉투는 ${ENV.min}~${ENV.max}P예요`);
  if (!Number.isInteger(count) || count < ENV.people[0] || count > ENV.people[1]) throw kitError('limit', `${ENV.people[1]}명까지 나눌 수 있어요`, { n: ENV.people[1] });
  const each = Math.floor(total / count);
  if (each < 10) throw kitError('invalid', '한 사람에게 10P 이상 돌아가게 해 주세요');
  const m = clean(memo, 30) || '포인트 봉투';
  return { msgtype: ENVELOPE, body: `🧧 ${m} (${count}명 · 1명 ${each}P)`, [ENVELOPE]: { id, total: each * count, count, each, memo: m, until: now + ENV.hours * 3600_000 } };
}
/** 봉투 상태: 연 사람(서버가 보낸 확인 이벤트만 믿는다), 남은 칸, 끝남 여부. 보낸 사람은 열 수 없다. */
export function envelopeState(env: TEvent, events: readonly TEvent[], me: string, now: number, serverId: string) {
  const d = env.content[ENVELOPE] as Envelope | undefined;
  if (!d) return null;
  const opened = events.filter((e) => e.type === ENVELOPE_OPEN && e.sender === serverId && (e.content as { id?: string }).id === d.id)
    .map((e) => (e.content as { user: string }).user);
  const people = [...new Set(opened)].slice(0, d.count);
  const left = d.count - people.length, expired = now > d.until;
  return { ...d, people, left, expired, mine: people.includes(me), canOpen: !expired && left > 0 && env.sender !== me && !people.includes(me),
    refund: expired ? left * d.each : 0 };
}

/* ── WeChat: 흔들어 친구 찾기 ── 폰을 흔든 시각·대략 위치를 서버에 보내면, 3초 안·1km 안에 흔든 사람끼리 짝지어 준다(서버).
 * 앱은 흔들기 감지와 요청 모양만 만든다. 위치는 소수 둘째 자리(약 1km)로 줄여 보낸다. */
export const SHAKE = { g: 18, hits: 3, windowMs: 800, cooldownMs: 5_000 } as const;
export function shakeDetector(onShake: () => void, now: () => number = Date.now) {
  let hits: number[] = [], last = -Infinity;
  return (ax: number, ay: number, az: number) => {
    const t = now();
    if (Math.hypot(ax, ay, az) < SHAKE.g) return false;
    hits = [...hits.filter((x) => t - x < SHAKE.windowMs), t];
    if (hits.length >= SHAKE.hits && t - last > SHAKE.cooldownMs) { last = t; hits = []; onShake(); return true; }
    return false;
  };
}
export const shakeRequest = (lat: number, lon: number, at = Date.now()) => {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw kitError('invalid', '위치를 확인하지 못했어요');
  return { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100, at };
};

/* ── WeChat: 미니 프로그램 ── 톡 안에서 여는 까까바 작은 앱(게임·쇼핑·경매). 우리 주소의 정해진 화면만 연다. */
export const MINI = 'com.kkakkabatalk.mini';
export const MINI_APPS = [
  { id: 'games', name: '게임', icon: '🎮', line: 'gamepad-2', path: '#/play' }, { id: 'live', name: '경매', icon: '🔨', line: 'radio', path: '#/live' },
  { id: 'haggle', name: '흥정', icon: '🤝', line: 'handshake', path: '#/haggle' }, { id: 'stores', name: '매장', icon: '🏪', line: 'store', path: '#/stores' },
  { id: 'lotto', name: '행운 번호', icon: '🍀', line: 'sparkles', path: '#/lotto' }, { id: 'points', name: '포인트', icon: '💰', line: 'star', path: '#/points' },
  { id: 'quiz', name: '퀴즈', icon: '❓', line: 'lightbulb', path: '#/quiz' }, { id: 'fortune', name: '운세', icon: '🔮', line: 'moon', path: '#/fortune' },
] as const;
export type MiniId = (typeof MINI_APPS)[number]['id'];
export const MINI_ORIGIN = 'https://kkakkaba.com/reward/';
export function miniUrl(id: string, roomId?: string) {
  const app = MINI_APPS.find((a) => a.id === id);
  if (!app) throw kitError('address', '열 수 없는 앱이에요');
  return `${MINI_ORIGIN}?from=talk${roomId ? `&room=${encodeURIComponent(roomId)}` : ''}${app.path}`;
}
export const miniShare = (id: MiniId, text = '') => {
  const app = MINI_APPS.find((a) => a.id === id)!;
  return { msgtype: MINI, body: `${app.icon} ${app.name} ${clean(text, 60)}`.trim(), [MINI]: { id } };
};
/** 최근 연 미니 프로그램 8개 (내 계정 데이터) */
export const recentMini = (list: readonly string[], used: MiniId) => [used, ...list.filter((x) => x !== used)].slice(0, 8);

/* ── Telegram: 봇 인라인 검색 ── 입력창이 "@상품 라면"처럼 시작하면 결과를 고르게 한다. 봇은 우리 것만. */
export const INLINE_BOTS = { 상품: 'products', 경매: 'auctions', 매장: 'stores', 스티커: 'stickers', 날씨: 'weather' } as const;
export type InlineBot = (typeof INLINE_BOTS)[keyof typeof INLINE_BOTS];
export function parseInline(input: string): { bot: InlineBot; q: string } | null {
  const m = /^@(\S+)\s(.*)$/su.exec(input);
  if (!m) return null;
  const bot = (INLINE_BOTS as Record<string, InlineBot>)[m[1]!.normalize('NFKC')];
  return bot ? { bot, q: clean(m[2], 40) } : null;
}
/** 입력이 바뀔 때마다 부르지 않게: 300ms 쉬었다 마지막 것만 */
export function debounce<A extends unknown[]>(fn: (...a: A) => void, ms = 300) {
  let t: ReturnType<typeof setTimeout> | undefined;
  return (...a: A) => { if (t) clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

/* ── Telegram: 예약 음성 방송 / Discord: 음성 대기방 ── 실제 음성은 WebRTC(중계 서버 필요). 여기서는 방 상태만. */
export const VOICE_ROOM = 'com.kkakkabatalk.voice'; // 방 상태 { mode, title, start?, open, speakers[] }
export type VoiceMode = 'lounge' | 'broadcast'; // lounge = 들어가 있으면 누구나 말함, broadcast = 진행자·말하기 허락받은 사람만
export interface VoiceState { mode: VoiceMode; title: string; start?: number; open: boolean; speakers: string[]; hands: string[] }
export function voiceSchedule(title: string, start: number, now = Date.now()): VoiceState {
  const t = clean(title, 40);
  if (!t) throw kitError('required', '방송 제목을 넣어 주세요');
  if (start < now + 60_000 || start > now + 30 * DAY) throw kitError('invalid', '1분 뒤부터 30일 안으로 정해 주세요');
  return { mode: 'broadcast', title: t, start, open: false, speakers: [], hands: [] };
}
export const voiceLounge = (title: string): VoiceState => ({ mode: 'lounge', title: clean(title, 40) || '음성 대기방', open: true, speakers: [], hands: [] });
export function voiceAct(s: VoiceState, act: 'open' | 'close' | 'hand' | 'allow' | 'mute', user: string, by: string, power: number): VoiceState {
  const host = power >= 50;
  if (act === 'hand') return s.mode === 'broadcast' && !s.hands.includes(user) && !s.speakers.includes(user) ? { ...s, hands: [...s.hands, user].slice(-100) } : s;
  if (!host && !(act === 'mute' && user === by)) throw kitError('ownerOnly', '진행자만 할 수 있어요');
  if (act === 'open') return { ...s, open: true };
  if (act === 'close') return { ...s, open: false, speakers: [], hands: [] };
  if (act === 'allow') return s.speakers.length >= 10 ? (() => { throw kitError('limit', '동시에 10명까지 말할 수 있어요', { n: 10 }); })()
    : { ...s, speakers: [...new Set([...s.speakers, user])], hands: s.hands.filter((x) => x !== user) };
  return { ...s, speakers: s.speakers.filter((x) => x !== user) };
}
export const canSpeak = (s: VoiceState, me: string) => s.open && (s.mode === 'lounge' || s.speakers.includes(me));

/* ── Snapchat: 친구 지도 ── 기본은 꺼짐. 켜면 친구에게만, 동네 수준(약 1km)으로, 정한 시간 뒤 자동으로 꺼짐.
 * 내 계정 데이터 com.kkakkabatalk.map { on, until, hide[] } · 위치는 비밀 대화방 방식(종단간 암호화)으로 친구에게만 보낸다. */
export const FRIEND_MAP = 'com.kkakkabatalk.map';
export const MAP_HOURS = [1, 8, 24] as const;
export interface MapPref { on: boolean; until: number; hide: string[] }
export function mapOn(hours: (typeof MAP_HOURS)[number], hide: readonly string[] = [], now = Date.now()): MapPref {
  if (!MAP_HOURS.includes(hours)) throw kitError('invalid', '1시간·8시간·24시간 중에 골라 주세요');
  return { on: true, until: now + hours * 3600_000, hide: [...new Set(hide)] };
}
export const mapActive = (p: MapPref | undefined, now: number) => !!p?.on && now < p.until;
export const coarse = (lat: number, lon: number) => ({ lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 });
/** 지도에 보일 친구: 친구이고, 위치가 2시간 안이고, 나를 숨기지 않은 사람 */
export function mapFriends(spots: readonly { user: string; lat: number; lon: number; at: number; hide?: readonly string[] }[], friends: readonly string[], me: string, now: number) {
  const f = new Set(friends);
  return spots.filter((s) => f.has(s.user) && now - s.at < 2 * 3600_000 && !(s.hide ?? []).includes(me)).map((s) => ({ ...s, ...coarse(s.lat, s.lon) }));
}

/* ── Snapchat: 불꽃 복구 ── 끊긴 대화 불꽃(3일 이상)을 끊긴 날로부터 2일 안에, 둘이 합쳐 30일에 1번 되살린다. 포인트는 받지 않는다. */
export const STREAK_REPAIR = 'com.kkakkabatalk.streak_repair'; // 방 상태 { days: number[] } (KST 날짜 번호)
export function streakWithRepair(events: readonly TEvent[], a: string, b: string, repaired: readonly number[], now: number) {
  const days = new Map<number, Set<string>>();
  for (const e of events) {
    if (e.type !== 'm.room.message' || (e.sender !== a && e.sender !== b)) continue;
    const d = kstDay(e.origin_server_ts);
    (days.get(d) ?? days.set(d, new Set()).get(d)!).add(e.sender);
  }
  const fixed = new Set(repaired);
  const ok = (d: number) => days.get(d)?.size === 2 || fixed.has(d);
  const today = kstDay(now);
  let d = ok(today) ? today : today - 1, n = 0;
  while (ok(d)) { n++; d--; }
  // 복구 후보: 오늘·어제 중 끊긴 하루가 있고 그 앞이 3일 이상 이어졌을 때
  let gap: number | null = null, before = 0;
  for (const g of [today - 1, today - 2]) {
    if (ok(g)) continue;
    let k = g - 1, c = 0;
    while (ok(k)) { c++; k--; }
    if (c >= 3) { gap = g; before = c; break; }
  }
  const lastFix = Math.max(-Infinity, ...repaired);
  const canRepair = gap !== null && today - lastFix >= 30;
  return { days: n, canRepair, gap, restored: canRepair ? before + 1 + (gap === today - 2 && ok(today - 1) ? 1 : 0) : 0 };
}
export const repairContent = (prev: readonly number[] | undefined, gap: number) => ({ days: [...(prev ?? []), gap].slice(-12) });

/* ── Discord: 등급 이름 색 ── 새싹~큰나무 등급마다 이름 색. 색은 글자 대비 4.5:1 이상인 진한 쪽. */
export const GRADE_COLORS = [
  { name: '새싹', min: 0, color: '#3f7d20' }, { name: '떡잎', min: 3_000, color: '#2f7a5f' },
  { name: '꽃봉오리', min: 20_000, color: '#b0306a' }, { name: '꽃', min: 100_000, color: '#c2185b' },
  { name: '열매', min: 300_000, color: '#b3261e' }, { name: '큰나무', min: 1_000_000, color: '#5b3a1e' },
] as const;
export function gradeColor(earned: number) {
  let g: (typeof GRADE_COLORS)[number] = GRADE_COLORS[0];
  for (const x of GRADE_COLORS) if (earned >= x.min) g = x;
  return g;
}

/* ── WhatsApp: 공지 기간 ── 공지를 24시간·7일·30일만 고정. pins.ts 목록과 함께 쓰는 만료 표. */
export const PIN_UNTIL = 'com.kkakkabatalk.pin_until'; // 방 상태 { [eventId]: 만료 ms }
export const PIN_DURATIONS = { day: DAY, week: 7 * DAY, month: 30 * DAY } as const;
export function pinUntil(prev: Record<string, number> | undefined, eventId: string, k: keyof typeof PIN_DURATIONS, now = Date.now()) {
  const next = Object.fromEntries(Object.entries(prev ?? {}).filter(([, t]) => t > now));
  next[eventId] = now + PIN_DURATIONS[k];
  return next;
}
export const pinExpired = (until: Record<string, number> | undefined, eventId: string, now: number) => {
  const t = until?.[eventId];
  return typeof t === 'number' && t <= now;
};

/* ── Signal·Viber: 캡처 알림 ── 비밀 대화방에서 캡처하면 "○○님이 화면을 캡처했어요"를 남긴다.
 * 안드로이드는 캡처를 막고(FLAG_SECURE), 막을 수 없는 기기에서 캡처를 알아챘을 때만 이 알림을 보낸다. 웹은 알아챌 수 없다. */
export const SCREENSHOT = 'com.kkakkabatalk.screenshot';
export const screenshotNotice = (name: string) => ({ msgtype: 'm.notice', body: `📸 ${clean(name, 20)}님이 화면을 캡처했어요`, [SCREENSHOT]: true });

/* ── Viber: 숨은 대화방 ── 목록에서 숨기고 PIN(secure.ts newLock/checkLock)을 넣어야 보인다. 숨긴 방은 알림 내용도 감춘다.
 * 내 계정 데이터 com.kkakkabatalk.hidden { rooms[], lock } */
export const HIDDEN = 'com.kkakkabatalk.hidden';
export const HIDDEN_MAX = 50;
export function toggleHidden(rooms: readonly string[] | undefined, roomId: string) {
  const s = new Set(rooms ?? []);
  if (s.has(roomId)) s.delete(roomId);
  else { if (s.size >= HIDDEN_MAX) throw kitError('limit', `${HIDDEN_MAX}개까지 숨길 수 있어요`, { n: HIDDEN_MAX }); s.add(roomId); }
  return [...s];
}
export const visibleRooms = <T extends { roomId: string }>(rooms: readonly T[], hidden: readonly string[] | undefined, unlocked: boolean) =>
  unlocked ? rooms : rooms.filter((r) => !(hidden ?? []).includes(r.roomId));
export const hiddenPushText = '새 메시지가 있어요';

/* ── BeReal식: 하루 한 번 동시 사진 ── 매일 같은 무작위 시각(10~22시, 날짜로 정해져 누구나 같음)에 알림,
 * 2분 안에 앞·뒤 사진 두 장. 늦으면 "늦게" 표시. 친구 것은 내가 올린 뒤에만 보인다. 포인트는 주지 않는다. */
export const MOMENT = 'com.kkakkabatalk.moment';
export const MOMENT_WINDOW_MS = 2 * 60_000;
export function momentTime(kstDayNo: number) {
  let x = (kstDayNo * 2654435761) >>> 0;
  x ^= x >>> 16; x = Math.imul(x, 2246822507) >>> 0; x ^= x >>> 13;
  const minute = 10 * 60 + (x % (12 * 60)); // 10:00~21:59
  return kstDayNo * DAY - KST + minute * 60_000;
}
export const momentToday = (now: number) => momentTime(kstDay(now));
export function momentContent(front: string, back: string, now = Date.now()) {
  if (![front, back].every((u) => /^mxc:\/\/[\w.-]+\/[\w-]+$/.test(u))) throw kitError('uploadOnly', '앱에서 찍은 사진만 올릴 수 있어요');
  const at = momentToday(now);
  if (now < at) throw kitError('wait', '오늘 알림이 오면 찍을 수 있어요');
  return { msgtype: MOMENT, body: '📷 오늘의 순간', [MOMENT]: { front, back, day: kstDay(now), late: now > at + MOMENT_WINDOW_MS } };
}
export function momentFeed(events: readonly TEvent[], me: string, now: number) {
  const day = kstDay(now);
  const today = events.filter((e) => !e.redacted && e.content.msgtype === MOMENT && (e.content[MOMENT] as { day?: number })?.day === day);
  const posted = today.some((e) => e.sender === me);
  const mine = new Map<string, TEvent>();
  for (const e of today) if (!mine.has(e.sender)) mine.set(e.sender, e); // 한 사람 하루 1장(먼저 올린 것)
  return { posted, items: posted ? [...mine.values()] : [], waiting: posted ? 0 : mine.size };
}

/* 답장이 원 메시지를 가리키는지 (앨범·노트 댓글에 씀) */
export const repliesTo = (e: TEvent, id: string) => relOf(e).event_id === id || (e.content['m.relates_to'] as { 'm.in_reply_to'?: { event_id?: string } } | undefined)?.['m.in_reply_to']?.event_id === id;
