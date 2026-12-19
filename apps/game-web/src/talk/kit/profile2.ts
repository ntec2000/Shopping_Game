/**
 * 해외 앱 프로필 기능 (우리 디자인·이름으로). 기본 프로필·꾸미기·별명·등급은 이미 있다(profile.ts 화면, login.ts 별명).
 * Discord 커뮤니티별 프로필·테두리·배너·지금 하는 것 · Telegram 항목별 공개 범위·친구 전용 사진·생일·이모지 상태
 * WhatsApp/LINE 상태 자동 지움·바꾼 내용 소식 올리기 선택 · Instagram 하이라이트·링크 여러 개·친한 친구
 * Snapchat 아바타·우정 배지 · LinkedIn/X 인증 배지·프로필 본 사람(기본 꺼짐)·대표 글 · Steam/Xbox 업적 진열장·등급별 테두리
 * Signal 아이디만 공개·대화한 사람에게만 프로필
 * 내 계정 데이터 com.kkakkabatalk.profile2 에 둔다. 남에게 보이는 값은 profileView()가 공개 범위로 거른 것뿐이다.
 */
import { kitError } from './errors.ts';
import { relOf, type TEvent } from './event.ts';
import { gradeColor } from './world2.ts';

const DAY = 86_400_000, KST = 9 * 3600_000;
const clean = (s: unknown, max: number) => (typeof s === 'string' ? s.normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : '').slice(0, max);
const MXC = /^mxc:\/\/[\w.-]+\/[\w-]+$/;

export const PROFILE2 = 'com.kkakkabatalk.profile2';

/* ── 항목별 공개 범위 (Telegram·Signal) ── */
export type Audience = 'everyone' | 'friends' | 'close' | 'chatted' | 'nobody';
export const AUDIENCES: readonly Audience[] = ['everyone', 'friends', 'close', 'chatted', 'nobody'];
export type Field = 'photo' | 'bio' | 'birthday' | 'status' | 'links' | 'activity' | 'badges' | 'showcase' | 'highlights' | 'lastSeen';
/** 기본값: 사진·소개·배지·진열장은 모두에게, 생일·지금 하는 것·마지막 접속은 친구에게만 */
export const PRIVACY_DEFAULT: Record<Field, Audience> = {
  photo: 'everyone', bio: 'everyone', birthday: 'friends', status: 'everyone', links: 'everyone',
  activity: 'friends', badges: 'everyone', showcase: 'everyone', highlights: 'friends', lastSeen: 'friends',
};
export interface Viewer { id: string; friend: boolean; close: boolean; chatted: boolean }
export function canSee(a: Audience, v: Viewer, owner: string) {
  if (v.id === owner) return true;
  switch (a) {
    case 'everyone': return true;
    case 'friends': return v.friend;
    case 'close': return v.close;
    case 'chatted': return v.chatted || v.friend;
    default: return false;
  }
}

/* ── 프로필 본체 ── */
export interface Link { label: string; url: string }
export interface Highlight { id: string; title: string; cover?: string; stories: string[] }
export interface Showcase { kind: 'achievement' | 'game' | 'badge'; id: string; label: string; value?: string }
export interface Profile2 {
  privacy: Record<Field, Audience>;
  /** 친구에게만 보이는 사진 (나머지에게는 기본 사진) */
  friendPhoto?: string;
  banner?: string; bannerMotion: boolean; frame?: string;
  birthday?: { m: number; d: number; y?: number };
  emoji?: string;
  status?: { text: string; until?: number };
  activity?: { kind: 'game' | 'auction' | 'shopping' | 'listening'; label: string; since: number };
  links: Link[]; highlights: Highlight[]; pinnedPost?: string;
  showcase: Showcase[];
  avatar?: { body: number; hair: number; face: number; outfit: number; color: number };
  close: string[];
  /** 프로필 본 사람 기록·보이기. 기본 꺼짐. 켠 사람끼리만 서로 보인다. */
  viewsOn: boolean;
  /** 커뮤니티(스페이스)별 다른 프로필 */
  perSpace: Record<string, { name?: string; photo?: string; bio?: string }>;
  /** 프로필을 바꾸면 친구 소식에 올릴지 */
  shareChanges: boolean;
}
export const emptyProfile = (): Profile2 => ({
  privacy: { ...PRIVACY_DEFAULT }, bannerMotion: false, links: [], highlights: [], showcase: [], close: [], viewsOn: false, perSpace: {}, shareChanges: false,
});
export function setPrivacy(p: Profile2, field: Field, a: Audience): Profile2 {
  if (!(field in PRIVACY_DEFAULT) || !AUDIENCES.includes(a)) throw kitError('invalid', '공개 범위가 맞지 않아요');
  return { ...p, privacy: { ...p.privacy, [field]: a } };
}

/* 테두리·배너: 등급(모은 포인트)에 따라 고를 수 있는 것이 늘어난다(Steam 레벨). 꾸미기 상점에서 산 것도 쓸 수 있다. */
export const FRAMES = [
  { id: 'leaf', label: '잎사귀', minEarned: 0 }, { id: 'sprout', label: '떡잎 테두리', minEarned: 3_000 },
  { id: 'bud', label: '꽃봉오리 테두리', minEarned: 20_000 }, { id: 'bloom', label: '꽃 테두리', minEarned: 100_000 },
  { id: 'fruit', label: '열매 테두리', minEarned: 300_000 }, { id: 'tree', label: '큰나무 테두리', minEarned: 1_000_000 },
] as const;
export const framesFor = (earned: number, owned: readonly string[] = []): string[] => FRAMES.filter((f) => earned >= f.minEarned || owned.includes(f.id)).map((f) => f.id);
export function setLook(p: Profile2, look: { frame?: string; banner?: string; bannerMotion?: boolean }, earned: number, owned: readonly string[] = []): Profile2 {
  if (look.frame && !framesFor(earned, owned).includes(look.frame)) throw kitError('ownerOnly', '아직 쓸 수 없는 테두리예요');
  if (look.banner && !MXC.test(look.banner)) throw kitError('uploadOnly', '앱에 올린 사진만 쓸 수 있어요');
  return { ...p, frame: look.frame ?? p.frame, banner: look.banner ?? p.banner, bannerMotion: look.bannerMotion ?? p.bannerMotion };
}

/* 생일: 연도는 선택. 친구에게 그날 0시(KST) 알림. 14세 미만이면 연도를 저장하지 않는다(나이 노출 방지). */
export function setBirthday(p: Profile2, m: number, d: number, y?: number, child = false): Profile2 {
  const dim = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (!Number.isInteger(m) || m < 1 || m > 12 || !Number.isInteger(d) || d < 1 || d > dim[m - 1]!) throw kitError('invalid', '날짜가 맞지 않아요');
  const year = !child && y && y >= 1900 && y <= new Date().getFullYear() ? y : undefined;
  return { ...p, birthday: { m, d, y: year } };
}
export function birthdaysToday(friends: readonly { id: string; birthday?: { m: number; d: number } }[], now: number) {
  const k = new Date(now + KST), m = k.getUTCMonth() + 1, d = k.getUTCDate();
  const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  return friends.filter((f) => f.birthday && ((f.birthday.m === m && f.birthday.d === d)
    || (f.birthday.m === 2 && f.birthday.d === 29 && !leap(k.getUTCFullYear()) && m === 2 && d === 28))).map((f) => f.id);
}

/* 이모지 상태·상태 메시지 자동 지움 (Telegram·WhatsApp) */
export const STATUS_TTL = { never: 0, hour: 3600_000, today: -1, week: 7 * DAY } as const;
export function setStatus(p: Profile2, text: string, emoji: string | undefined, ttl: keyof typeof STATUS_TTL, now = Date.now()): Profile2 {
  const t = clean(text, 60);
  const e = emoji ? [...clean(emoji, 8)].slice(0, 2).join('') : undefined;
  let until: number | undefined;
  if (ttl === 'today') until = Math.floor((now + KST) / DAY) * DAY + DAY - KST; // 오늘 자정(KST)
  else if (STATUS_TTL[ttl] > 0) until = now + STATUS_TTL[ttl];
  return { ...p, emoji: e, status: t ? { text: t, until } : undefined };
}
export const statusNow = (p: Profile2, now: number) => (p.status && (!p.status.until || now < p.status.until) ? p.status.text : '');

/* 지금 하는 것 (Discord): 앱 안 활동만(게임·경매·쇼핑). 2시간 지나면 자동으로 사라짐. 끌 수 있음(privacy.activity = nobody). */
export function setActivity(p: Profile2, kind: NonNullable<Profile2['activity']>['kind'], label: string, now = Date.now()): Profile2 {
  return { ...p, activity: { kind, label: clean(label, 30), since: now } };
}
export const activityNow = (p: Profile2, now: number) => (p.activity && now - p.activity.since < 2 * 3600_000 ? p.activity : undefined);

/* 링크 여러 개 (Instagram): 5개, https만, 짧은 주소·내부망 주소는 막는다 */
const SHORTENERS = /^(bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|is\.gd|buff\.ly|me2\.do|vo\.la)$/i;
export function setLinks(p: Profile2, links: readonly Link[]): Profile2 {
  if (links.length > 5) throw kitError('limit', '링크는 5개까지예요', { n: 5 });
  const out = links.map((l) => {
    let u: URL;
    try { u = new URL(clean(l.url, 300)); } catch { throw kitError('address', '주소가 맞지 않아요'); }
    if (u.protocol !== 'https:' || SHORTENERS.test(u.hostname) || /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname) || u.username || u.password)
      throw kitError('address', 'https 주소만, 짧은 주소는 쓸 수 없어요');
    return { label: clean(l.label, 20) || u.hostname, url: u.toString() };
  });
  return { ...p, links: out };
}

/* 하이라이트 (Instagram): 지난 스토리를 묶어 프로필에. 10개 묶음, 묶음당 50개 */
export function setHighlight(p: Profile2, h: Highlight): Profile2 {
  const title = clean(h.title, 16);
  if (!title) throw kitError('required', '이름을 넣어 주세요');
  if (h.stories.length > 50) throw kitError('limit', '하이라이트 하나에 50개까지예요', { n: 50 });
  if (h.cover && !MXC.test(h.cover)) throw kitError('uploadOnly', '앱에 올린 사진만 쓸 수 있어요');
  const rest = p.highlights.filter((x) => x.id !== h.id);
  if (rest.length >= 10) throw kitError('limit', '하이라이트는 10개까지예요', { n: 10 });
  return { ...p, highlights: [...rest, { ...h, title, stories: [...new Set(h.stories)] }] };
}

/* 친한 친구 (Instagram): 친구 중에서만, 100명. 스토리·사진을 이 목록에만 공유할 수 있다. */
export function setClose(p: Profile2, ids: readonly string[], friends: readonly string[]): Profile2 {
  const f = new Set(friends), c = [...new Set(ids)].filter((x) => f.has(x));
  if (c.length > 100) throw kitError('limit', '친한 친구는 100명까지예요', { n: 100 });
  return { ...p, close: c };
}

/* 아바타 (Snapchat): 직접 만든 그림 조각 번호만. 프로필·친구 지도에 쓴다. */
export const AVATAR_PARTS = { body: 6, hair: 12, face: 10, outfit: 12, color: 8 } as const;
export function setAvatar(p: Profile2, a: NonNullable<Profile2['avatar']>): Profile2 {
  for (const [k, max] of Object.entries(AVATAR_PARTS)) {
    const v = a[k as keyof typeof AVATAR_PARTS];
    if (!Number.isInteger(v) || v < 0 || v >= max) throw kitError('invalid', '아바타 조각이 맞지 않아요');
  }
  return { ...p, avatar: { ...a } };
}

/* 우정 배지 (Snapchat): 친구가 된 지 얼마나, 대화 불꽃 며칠. 서로 친구일 때만 보인다. */
export function friendshipBadges(friendSince: number | undefined, streakDays: number, now: number) {
  const out: string[] = [];
  if (friendSince) {
    const days = Math.floor((now - friendSince) / DAY);
    if (days >= 365) out.push(`🎂 친구 ${Math.floor(days / 365)}년`);
    else if (days >= 100) out.push('💯 친구 100일');
    else if (days >= 30) out.push('🌙 친구 한 달');
  }
  if (streakDays >= 100) out.push(`💎 불꽃 ${streakDays}일`);
  else if (streakDays >= 3) out.push(`🔥 불꽃 ${streakDays}일`);
  return out;
}

/* 인증 배지 (LinkedIn·X): 본인 인증(이메일·소셜 로그인), 매장 인증(사장님 등록 확인), 운영진. 서버가 붙인 것만 믿는다. */
export type Verified = 'email' | 'sso' | 'store' | 'staff';
export const VERIFIED_LABEL: Record<Verified, string> = { email: '✉️ 이메일 인증', sso: '✅ 본인 인증', store: '🏪 매장 인증', staff: '🛡️ 운영진' };
export const verifiedBadges = (fromServer: unknown): Verified[] =>
  Array.isArray(fromServer) ? fromServer.filter((x): x is Verified => typeof x === 'string' && x in VERIFIED_LABEL) : [];

/* 프로필 본 사람 (LinkedIn): 기본 꺼짐. 켠 사람끼리만 기록·확인. 30일 지나면 지움(서버). */
export const VIEWS_KEEP_DAYS = 30;
export const shouldRecordView = (viewerOn: boolean, ownerOn: boolean, viewer: string, owner: string) => viewerOn && ownerOn && viewer !== owner;
export function recentViewers(list: readonly { viewer: string; at: number }[], now: number) {
  const seen = new Map<string, number>();
  for (const v of list) if (now - v.at < VIEWS_KEEP_DAYS * DAY) seen.set(v.viewer, Math.max(seen.get(v.viewer) ?? 0, v.at));
  return [...seen].map(([viewer, at]) => ({ viewer, at })).sort((a, b) => b.at - a.at).slice(0, 100);
}

/* 대표 글 고정 (X): 내 스토리·쓰레드 글 하나 */
export const pinPost = (p: Profile2, e: TEvent | null, me: string): Profile2 => {
  if (e && (e.sender !== me || e.redacted)) throw kitError('ownerOnly', '내 글만 고정할 수 있어요');
  return { ...p, pinnedPost: e ? e.event_id : undefined };
};

/* 업적 진열장 (Steam·Xbox): 딴 배지·게임 최고 기록 중 6개를 골라 진열. 서버가 준 목록 안에서만 고른다. */
export function setShowcase(p: Profile2, pick: readonly string[], owned: readonly Showcase[]): Profile2 {
  if (pick.length > 6) throw kitError('limit', '진열장은 6칸이에요', { n: 6 });
  const map = new Map(owned.map((x) => [x.id, x]));
  const s = [...new Set(pick)].map((id) => map.get(id)).filter((x): x is Showcase => !!x);
  if (s.length !== new Set(pick).size) throw kitError('invalid', '아직 얻지 않은 업적이 있어요');
  return { ...p, showcase: s };
}

/* 커뮤니티별 프로필 (Discord) */
export function setSpaceProfile(p: Profile2, spaceId: string, v: { name?: string; photo?: string; bio?: string } | null): Profile2 {
  const per = { ...p.perSpace };
  if (!v) { delete per[spaceId]; return { ...p, perSpace: per }; }
  if (v.photo && !MXC.test(v.photo)) throw kitError('uploadOnly', '앱에 올린 사진만 쓸 수 있어요');
  if (!per[spaceId] && Object.keys(per).length >= 50) throw kitError('limit', '커뮤니티 50곳까지예요', { n: 50 });
  per[spaceId] = { name: v.name ? clean(v.name, 20) : undefined, photo: v.photo, bio: v.bio ? clean(v.bio, 120) : undefined };
  return { ...p, perSpace: per };
}

/* 바꾼 내용 소식 올리기 (LINE): 켜 둔 사람만, 사진·배경·상태 바뀐 것만 짧게 */
export function changeNotice(before: Profile2, after: Profile2, name: string) {
  if (!after.shareChanges) return null;
  const parts: string[] = [];
  if (before.banner !== after.banner) parts.push('배경');
  if (before.frame !== after.frame) parts.push('테두리');
  if (before.status?.text !== after.status?.text && after.status) parts.push('상태');
  if (before.avatar !== after.avatar && after.avatar) parts.push('아바타');
  return parts.length ? { msgtype: 'm.notice', body: `✨ ${clean(name, 20)}님이 ${parts.join('·')}을(를) 바꿨어요` } : null;
}

/* 남에게 보이는 프로필: 공개 범위로 거른다. 전화번호는 아예 없다(Signal식 아이디만). */
export function profileView(p: Profile2, owner: string, v: Viewer, base: { name: string; photo?: string; bio?: string; earned: number; badges?: string[] }, now: number, spaceId?: string) {
  const see = (f: Field) => canSee(p.privacy[f], v, owner);
  const sp = spaceId ? p.perSpace[spaceId] : undefined;
  const photo = see('photo') ? (sp?.photo ?? ((v.friend || v.id === owner) && p.friendPhoto ? p.friendPhoto : base.photo)) : undefined;
  return {
    id: owner, name: sp?.name ?? base.name, photo, bio: see('bio') ? (sp?.bio ?? base.bio) : undefined,
    nameColor: gradeColor(base.earned).color, frame: p.frame, banner: p.banner, bannerMotion: p.bannerMotion, avatar: p.avatar,
    emoji: see('status') ? p.emoji : undefined, status: see('status') ? statusNow(p, now) || undefined : undefined,
    activity: see('activity') ? activityNow(p, now) : undefined,
    birthday: see('birthday') && p.birthday ? { m: p.birthday.m, d: p.birthday.d } : undefined,
    links: see('links') ? p.links : [], highlights: see('highlights') ? p.highlights : [],
    showcase: see('showcase') ? p.showcase : [], badges: see('badges') ? base.badges ?? [] : [], pinnedPost: p.pinnedPost,
  };
}

/* 하이라이트에 넣을 수 있는 지난 스토리: 내 스토리 방의 내 글 */
export const myStories = (events: readonly TEvent[], me: string) =>
  events.filter((e) => e.sender === me && !e.redacted && e.type === 'm.room.message' && relOf(e).rel_type !== 'm.thread').map((e) => e.event_id);
