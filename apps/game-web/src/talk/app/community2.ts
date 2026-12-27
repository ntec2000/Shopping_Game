/**
 * 해외 커뮤니티 앱 기능 (우리 디자인·이름으로). kit/community.ts(밴드식 스페이스) 위에 얹는다.
 * Discord 채널 종류·역할별 입장·규칙 동의·관심사·포럼 태그 · Reddit 추천 투표·플레어·활동 점수·자동 관리
 * Facebook 그룹 가입 질문·단원 배지·안내 목차·그룹 장터 · Telegram 토픽·채널 댓글
 * WhatsApp 커뮤니티 묶음·전체 공지 · Circle류 회원 찾기·소개 · Nextdoor 동네 게시판 · Meetup 대기 명단 · Strava 클럽 순위
 * 활동 점수·순위는 보여 주기만 하고 포인트·경품을 주지 않는다. 장터 글은 중고 거래 안전 제한(market.ts·safety.ts)을 그대로 거친다.
 */
import { kitError } from '../kit/errors.ts';
import { bodyOf, relOf, type TEvent } from '../kit/event.ts';
import { allowed, bannedWord, maskPii, type AgeBand } from './safety.ts';
import { newListing, type Listing } from './market.ts';
import { dongValid, type DongAuth } from './local.ts';

const DAY = 86_400_000;
const clean = (s: unknown, max: number) => (typeof s === 'string' ? s.normalize('NFKC').replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : '').slice(0, max);

/* ── Discord: 채널 종류 ── 스페이스 안 방마다 종류를 붙인다. 공지 채널은 운영진만 쓴다. */
export const CHANNEL = 'com.kkakkabatalk.channel'; // 방 상태 { kind, minRole, tags? }
export type ChannelKind = 'text' | 'voice' | 'notice' | 'forum' | 'market';
export const CHANNEL_KINDS: readonly ChannelKind[] = ['text', 'voice', 'notice', 'forum', 'market'];
export interface ChannelMeta { kind: ChannelKind; minRole: number; tags: string[] }
export function channelMeta(kind: ChannelKind, minRole = 0, tags: readonly string[] = []): ChannelMeta {
  if (!CHANNEL_KINDS.includes(kind)) throw kitError('invalid', '채널 종류가 맞지 않아요');
  if (![0, 10, 20, 50, 100].includes(minRole)) throw kitError('invalid', '들어갈 수 있는 등급이 맞지 않아요');
  const t = [...new Set(tags.map((x) => clean(x, 12)).filter(Boolean))];
  if (t.length > 20) throw kitError('limit', '태그는 20개까지예요', { n: 20 });
  return { kind, minRole, tags: kind === 'forum' ? t : [] };
}
/** 방을 만들 때 넣는 권한: 공지 채널은 운영진(50)만 글쓰기 */
export const channelPower = (kind: ChannelKind) => (kind === 'notice' ? { events_default: 50 } : { events_default: 0 });
/** 역할별 입장: 내 등급이 채널 최소 등급 이상인 방만 목록에 보인다 */
export const visibleChannels = <T extends { meta: ChannelMeta }>(list: readonly T[], myRole: number) => list.filter((c) => myRole >= c.meta.minRole);

/* ── Discord: 처음 들어올 때 규칙 동의·관심사 / Facebook: 가입 질문 ── */
export const ONBOARD = 'com.kkakkabatalk.onboard'; // 스페이스 상태 { rules[], questions[], interests[] }
/** 가입 답(메시지). 규칙(ONBOARD 상태)과 타입을 나눠야 회원이 답은 보내도 규칙은 못 바꾼다 */
/** 공식 광장과 헷갈리는 이름(띄어쓰기·기호 무시). 회원이 만드는 모임에는 쓰지 못한다 */
export const officialName = (t: string) => /까까바톡?(광장|공식|운영)|kkakkaba ?talk ?(square|official)/i.test(t.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, '').replace(/\s+/g, ''));
export const JOIN_ANSWER = 'com.kkakkabatalk.onboard.answer';
/** events를 덮어쓰면 Synapse 기본값이 사라져 운영진(50)이 방을 닫거나(tombstone) 권한을 바꿀 수 있다. 늘 함께 넣는다 */
export const SAFE_EVENTS = { 'm.room.power_levels': 100, 'm.room.tombstone': 100, 'm.room.server_acl': 100, 'm.room.encryption': 100, 'm.room.history_visibility': 100, 'm.room.name': 50, 'm.room.avatar': 50, 'm.room.canonical_alias': 50 } as const;
export interface Onboard { rules: string[]; questions: string[]; interests: string[] }
export function onboardSetup(rules: readonly string[], questions: readonly string[], interests: readonly string[]): Onboard {
  const r = rules.map((x) => clean(x, 200)).filter(Boolean), q = questions.map((x) => clean(x, 100)).filter(Boolean);
  const i = [...new Set(interests.map((x) => clean(x, 16)).filter(Boolean))];
  if (r.length > 10 || q.length > 3 || i.length > 30) throw kitError('limit', '규칙 10개, 질문 3개, 관심사 30개까지예요', { n: 10 });
  return { rules: r, questions: q, interests: i };
}
/** 가입 신청(knock reason)에 넣을 답. 규칙에 동의해야 하고 질문마다 답이 있어야 한다. 개인정보는 가린다. */
export function joinAnswer(o: Onboard, agreed: boolean, answers: readonly string[], picks: readonly string[]) {
  if (o.rules.length && !agreed) throw kitError('required', '규칙에 동의해 주세요');
  const a = o.questions.map((_, k) => maskPii(clean(answers[k], 300)).text);
  if (a.some((x) => !x)) throw kitError('required', '질문에 모두 답해 주세요');
  const p = picks.filter((x) => o.interests.includes(x)).slice(0, 10);
  const reason = JSON.stringify({ agreed: true, answers: a, interests: p });
  if (reason.length > 1500) throw kitError('tooLong', '답이 너무 길어요', { n: 300 });
  return { reason, answers: a, interests: p };
}
export function readJoinAnswer(reason: unknown): { answers: string[]; interests: string[] } | null {
  try { const x = JSON.parse(String(reason)); return Array.isArray(x.answers) ? { answers: x.answers.map(String), interests: (x.interests ?? []).map(String) } : null; } catch { return null; }
}

/* ── Discord 포럼 태그 · Telegram 토픽 ── 글·토픽에 태그 붙이기, 태그로 거르기 */
export const TAGS = 'com.kkakkabatalk.tags';
export function withTags<T extends Record<string, unknown>>(c: T, tags: readonly string[], allowedTags: readonly string[]) {
  const t = [...new Set(tags)].filter((x) => allowedTags.includes(x)).slice(0, 5);
  return { ...c, [TAGS]: t };
}
export const byTag = (events: readonly TEvent[], tag: string) => events.filter((e) => ((e.content[TAGS] as string[] | undefined) ?? []).includes(tag));
export const TOPIC = 'com.kkakkabatalk.topic'; // 단체방 안 토픽: 첫 글이 토픽, 나머지는 m.thread 답글
export function topicStart(title: string, icon = '💬') {
  const t = clean(title, 40);
  if (!t) throw kitError('required', '토픽 이름을 넣어 주세요');
  return { msgtype: 'm.text', body: `${icon} ${t}`, [TOPIC]: { title: t, icon } };
}
export function topics(events: readonly TEvent[]) {
  const map = new Map<string, { id: string; title: string; icon: string; count: number; last: number }>();
  for (const e of events) if (!e.redacted && e.content[TOPIC]) { const x = e.content[TOPIC] as { title: string; icon: string }; map.set(e.event_id, { id: e.event_id, title: x.title, icon: x.icon, count: 0, last: e.origin_server_ts }); }
  for (const e of events) { const r = relOf(e); const t = r.rel_type === 'm.thread' && r.event_id ? map.get(r.event_id) : undefined; if (t && !e.redacted) { t.count++; t.last = Math.max(t.last, e.origin_server_ts); } }
  return [...map.values()].sort((a, b) => b.last - a.last);
}

/* ── Telegram: 채널 글 댓글 ── 채널(운영자만 글) 글마다 댓글 스레드. 구독자는 댓글만 쓴다. */
export const canPostInChannel = (myPower: number) => myPower >= 50;
export const channelComment = (postId: string, text: string) => {
  const b = clean(text, 500);
  if (!b) throw kitError('required', '댓글을 넣어 주세요');
  return { msgtype: 'm.text', body: maskPii(b).text, 'm.relates_to': { rel_type: 'm.thread', event_id: postId, is_falling_back: true, 'm.in_reply_to': { event_id: postId } } };
};

/* ── Reddit: 추천·비추천 ── 공감(m.reaction) 키 ▲/▼, 한 사람 한 표(마지막 표). 인기 순 = 점수와 시간 감쇠. */
export const UP = '▲', DOWN = '▼';
export function votes(events: readonly TEvent[]) {
  const last = new Map<string, Map<string, { v: 1 | -1; ts: number }>>(); // post → user → vote
  for (const e of events) {
    if (e.type !== 'm.reaction' || e.redacted) continue;
    const r = relOf(e); if (r.rel_type !== 'm.annotation' || !r.event_id || (r.key !== UP && r.key !== DOWN)) continue;
    const m = last.get(r.event_id) ?? last.set(r.event_id, new Map()).get(r.event_id)!;
    const prev = m.get(e.sender);
    if (!prev || prev.ts <= e.origin_server_ts) m.set(e.sender, { v: r.key === UP ? 1 : -1, ts: e.origin_server_ts });
  }
  const score = new Map<string, { up: number; down: number; score: number }>();
  for (const [id, m] of last) { let up = 0, down = 0; for (const x of m.values()) x.v > 0 ? up++ : down++; score.set(id, { up, down, score: up - down }); }
  return score;
}
/** 인기 점수: log10(|점수|) + 시간(12.5시간마다 1점). 새 글도 위로 올라올 기회가 있다. */
export function hot(score: number, ts: number) {
  const s = Math.sign(score), o = Math.log10(Math.max(Math.abs(score), 1));
  return Math.round((s * o + ts / 45_000_000) * 1e6) / 1e6;
}
export const sortHot = <T extends { id: string; ts: number }>(posts: readonly T[], sc: Map<string, { score: number }>) =>
  [...posts].sort((a, b) => hot(sc.get(b.id)?.score ?? 0, b.ts) - hot(sc.get(a.id)?.score ?? 0, a.ts));

/* ── Reddit: 플레어 / Facebook: 단원 배지 ── 커뮤니티마다 정한 꾸밈 이름표. 운영진이 주거나(배지) 회원이 고름(플레어). */
export const FLAIR = 'com.kkakkabatalk.flair'; // 스페이스 상태 { list: {id,label,emoji,self}[], users: {user: id} }
export interface Flair { id: string; label: string; emoji: string; self: boolean }
export const AUTO_BADGES = { newbie: '🌱 새 멤버', active: '🔥 열심 회원', helper: '🙌 도우미' } as const;
export function setFlair(state: { list?: Flair[]; users?: Record<string, string> } | undefined, user: string, flairId: string | null, by: string, byPower: number) {
  const list = state?.list ?? [], users = { ...(state?.users ?? {}) };
  if (flairId === null) { if (user !== by && byPower < 50) throw kitError('ownerOnly', '운영진만 바꿀 수 있어요'); delete users[user]; return { list, users }; }
  const f = list.find((x) => x.id === flairId);
  if (!f) throw kitError('invalid', '없는 이름표예요');
  if (byPower < 50 && (!f.self || user !== by)) throw kitError('ownerOnly', '이 이름표는 운영진이 줘요');
  users[user] = flairId;
  return { list, users };
}
/** 자동 배지: 가입 14일 안 = 새 멤버, 30일 동안 글·댓글 30개 이상 = 열심 회원, 남 글에 답 20개 이상 = 도우미 */
export function autoBadges(joinedAt: number, myPosts30d: number, myRepliesToOthers30d: number, now: number) {
  const b: string[] = [];
  if (now - joinedAt < 14 * DAY) b.push(AUTO_BADGES.newbie);
  if (myPosts30d >= 30) b.push(AUTO_BADGES.active);
  if (myRepliesToOthers30d >= 20) b.push(AUTO_BADGES.helper);
  return b;
}

/* ── Reddit: 활동 점수(카르마) ── 내 글·댓글이 받은 추천 - 비추천. 보여 주기만, 포인트로 바뀌지 않는다. */
export function activityScore(events: readonly TEvent[], user: string) {
  const mine = new Set(events.filter((e) => e.sender === user && e.type === 'm.room.message' && !e.redacted).map((e) => e.event_id));
  let n = 0;
  for (const [id, s] of votes(events)) if (mine.has(id)) n += s.score;
  return n;
}

/* ── Reddit: 자동 관리 ── 글이 올라오면 규칙으로 검토 대기·숨김을 정한다. 실제 숨김은 운영진 화면·서버가 한다. */
export interface AutoMod { minAccountDays: number; minScore: number; blockLinks: boolean; words: string[] }
export const AUTOMOD_DEFAULT: AutoMod = { minAccountDays: 3, minScore: -5, blockLinks: true, words: [] };
export type ModResult = { action: 'ok' | 'review' | 'hide'; why: string[] };
export function autoMod(rule: AutoMod, text: string, authorAgeDays: number, authorScore: number, authorPower: number): ModResult {
  if (authorPower >= 50) return { action: 'ok', why: [] };
  const why: string[] = [];
  if (bannedWord(text)) return { action: 'hide', why: ['banned'] };
  if (rule.words.some((w) => w && text.includes(w))) why.push('word');
  if (authorAgeDays < rule.minAccountDays) why.push('new');
  if (authorScore < rule.minScore) why.push('score');
  if (rule.blockLinks && /https?:\/\/|www\./i.test(text) && authorAgeDays < 30) why.push('link');
  if (maskPii(text).found) why.push('pii');
  return { action: why.length ? 'review' : 'ok', why };
}

/* ── Facebook: 단원 안내(목차) ── 운영진이 고른 글을 차례대로 묶는다 */
export const GUIDES = 'com.kkakkabatalk.guides'; // 스페이스 상태 { list: {title, items: eventId[]}[] }
export function guideSet(prev: { list?: { title: string; items: string[] }[] } | undefined, title: string, items: readonly string[]) {
  const t = clean(title, 40);
  if (!t) throw kitError('required', '안내 제목을 넣어 주세요');
  if (items.length > 30) throw kitError('limit', '안내 하나에 글 30개까지예요', { n: 30 });
  const list = (prev?.list ?? []).filter((g) => g.title !== t);
  if (list.length >= 20) throw kitError('limit', '안내는 20개까지예요', { n: 20 });
  return { list: [...list, { title: t, items: [...new Set(items)] }] };
}

/* ── Facebook: 그룹 장터 ── 중고 거래 규칙 그대로(19세 미만 판매 X, 금지 품목 X, 가격 한도). 그룹 안에서만 보인다. */
export function groupListing(x: Omit<Listing, 'status' | 'createdAt'>, band: AgeBand, guardianOk: boolean, now: number) {
  if (!allowed(band, 'marketPost', guardianOk)) throw kitError('ownerOnly', '19세 이상만 판매 글을 쓸 수 있어요');
  return newListing(x, now);
}

/* ── WhatsApp: 커뮤니티 묶음·전체 공지 ── 단체방 여러 개를 한 스페이스로 묶고, 공지는 공지 방 한 곳에만 쓰면 모든 방에 알림 */
export const ANNOUNCE = 'com.kkakkabatalk.announce';
export const MAX_GROUPS_IN_COMMUNITY = 50;
export function linkGroups(current: readonly string[], add: readonly string[]) {
  const s = [...new Set([...current, ...add])];
  if (s.length > MAX_GROUPS_IN_COMMUNITY) throw kitError('limit', `커뮤니티에 단체방 ${MAX_GROUPS_IN_COMMUNITY}개까지 묶을 수 있어요`, { n: MAX_GROUPS_IN_COMMUNITY });
  return s;
}
export function announceAll(text: string, myPower: number) {
  if (myPower < 50) throw kitError('ownerOnly', '운영진만 전체 공지를 보낼 수 있어요');
  const b = clean(text, 1000);
  if (!b) throw kitError('required', '공지 내용을 넣어 주세요');
  return { msgtype: 'm.notice', body: `📢 ${b}`, [ANNOUNCE]: true };
}
/** 각 단체방에 띄울 공지 미리보기(방마다 따로 보내지 않고 공지 방 이벤트를 가리킨다) */
export const announcePointer = (spaceAnnounceRoom: string, eventId: string) => ({ [ANNOUNCE]: { room: spaceAnnounceRoom, event: eventId } });

/* ── Circle·Mighty: 회원 소개·찾기 ── 커뮤니티 안 소개(공개 여부 본인 선택), 지역(동 이름)·관심사로 찾기 */
export const MEMBER_CARD = 'com.kkakkabatalk.member'; // 스페이스 상태 state_key = 사용자
export interface MemberCard { intro: string; dong?: string; interests: string[]; listed: boolean }
export function memberCard(intro: string, interests: readonly string[], listed: boolean, auth?: DongAuth | null, now = Date.now()): MemberCard {
  const i = maskPii(clean(intro, 120)).text;
  return { intro: i, dong: auth && dongValid(auth, now) ? auth.name : undefined, interests: [...new Set(interests.map((x) => clean(x, 16)).filter(Boolean))].slice(0, 10), listed };
}
export function findMembers(cards: readonly (MemberCard & { user: string })[], q: { dong?: string; interest?: string; text?: string }) {
  const t = clean(q.text, 30).toLowerCase();
  return cards.filter((c) => c.listed && (!q.dong || c.dong === q.dong) && (!q.interest || c.interests.includes(q.interest))
    && (!t || c.intro.toLowerCase().includes(t) || c.user.toLowerCase().includes(t))).slice(0, 100);
}

/* ── Nextdoor: 동네 인증 주민만, 게시판 종류 ── local.ts 동네 인증을 입장 조건으로 쓴다 */
export const NEIGHBOR_BOARDS = ['lost', 'recommend', 'safety', 'free'] as const; // 분실물·추천 가게·안전 알림·자유
export type NeighborBoard = (typeof NEIGHBOR_BOARDS)[number];
export const canJoinNeighborhood = (auth: DongAuth | null | undefined, spaceDong: string, now: number) => dongValid(auth, now) && auth!.name === spaceDong;
/** 안전 알림은 빨리 퍼져야 해서 72시간 동안 맨 위. 다른 글은 최근 순 */
export function neighborFeed(posts: readonly { id: string; board: NeighborBoard; ts: number }[], now: number) {
  const urgent = (p: { board: NeighborBoard; ts: number }) => p.board === 'safety' && now - p.ts < 72 * 3600_000;
  return [...posts].sort((a, b) => Number(urgent(b)) - Number(urgent(a)) || b.ts - a.ts);
}

/* ── Meetup: 대기 명단 ── 정원이 차면 대기 순서대로, 취소가 나오면 앞 사람이 자동으로 참석 */
export function rsvpWithWaitlist(events: readonly TEvent[], id: string, cap: number, key = 'com.kkakkabatalk.meetup') {
  const last = new Map<string, { r: string; ts: number }>();
  for (const e of events) {
    const m = e.content[key] as { id?: string; rsvp?: string } | undefined;
    if (!m || m.id !== id || e.redacted) continue;
    const p = last.get(e.sender);
    if (!p || p.ts <= e.origin_server_ts) last.set(e.sender, { r: String(m.rsvp), ts: e.origin_server_ts });
  }
  // 처음 "yes"를 누른 시각 순서 (마음을 바꿨다 다시 오면 다시 맨 뒤)
  const yes = [...last].filter(([, v]) => v.r === 'yes').sort((a, b) => a[1].ts - b[1].ts).map(([u]) => u);
  return { going: yes.slice(0, Math.max(0, cap)), waiting: yes.slice(Math.max(0, cap)), full: yes.length >= cap };
}

/* ── Strava 클럽: 순위표·주간 챌린지 ── 이번 주(월~일, KST) 클럽 회원 기록. 기록 = 게임 판 수·인증 횟수 등 숫자. 포인트를 걸지 않는다. */
export function weekStart(now: number) {
  const k = now + 9 * 3600_000, d = new Date(k);
  const dow = (d.getUTCDay() + 6) % 7; // 월=0
  return Math.floor(k / DAY - dow) * DAY - 9 * 3600_000;
}
export function clubBoard(records: readonly { user: string; value: number; at: number }[], members: readonly string[], now: number, goal = 0) {
  const from = weekStart(now), m = new Set(members), sum = new Map<string, number>();
  for (const r of records) if (m.has(r.user) && r.at >= from && r.at <= now && Number.isFinite(r.value) && r.value > 0) sum.set(r.user, (sum.get(r.user) ?? 0) + Math.min(r.value, 10_000));
  const rows = [...sum].map(([user, value]) => ({ user, value, done: goal > 0 && value >= goal })).sort((a, b) => b.value - a.value || a.user.localeCompare(b.user));
  let rank = 0, prev = NaN;
  const ranked = rows.map((r, k) => { if (r.value !== prev) { rank = k + 1; prev = r.value; } return { ...r, rank }; });
  return { from, rows: ranked, total: rows.reduce((s, r) => s + r.value, 0), doneCount: rows.filter((r) => r.done).length };
}

/* 글 미리보기 (목록에서 공통) */
export const previewOf = (e: TEvent) => bodyOf(e).replace(/\s+/g, ' ').slice(0, 80);
