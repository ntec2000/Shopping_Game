/**
 * 대화 속 단어 → 관련 정보·광고 카드 ("오늘 돈가스 먹고 싶다" → 근처 돈가스 매장 카드).
 *
 * 개인정보 원칙 (바꾸면 안 됨):
 * - 글 분석은 각자 기기 안에서만 한다. 보내는 사람 앱과 받는 사람 앱이 각자 같은 글을 보고 각자 화면에 카드를 붙인다.
 *   카드를 메시지에 실어 보내지 않으므로 대화 내용도, 카드도 서버를 거치지 않는다.
 * - 서버에서는 카드 목록(단어 → 카드)만 내려받는다. 서버로 올리는 것은 "어떤 카드를 몇 번 보여 줬나"뿐(글·방·상대 X).
 * - 처음에는 꺼져 있다. 동의해야 켜지고, 언제든 끈다.
 * - 비밀(종단 암호화) 대화방, 사라지는 메시지 방, 숨긴 방, 14세 미만에게는 꺼진다.
 * - 건강·정치·종교·돈 빌리기·성·슬픔 같은 민감한 글에는 붙이지 않는다. 전화·계좌·이메일이 든 글은 가린 뒤에만 본다.
 * - 광고 카드에는 "광고", 정보 카드에는 "관련 정보"를 꼭 붙인다(표시광고법).
 * - 링크는 우리 앱 화면(kkakkaba.com/reward/#/...)만 연다.
 */
import { maskPii, type AgeBand } from './safety.ts';

export const CTX_CONSENT_VERSION = 2; // 2: 광고를 따로 고르고, 내가 쓴 말에서 관심사를 센다
export const CTX_CONSENT_TEXT =
  '대화 글을 이 기기 안에서만 읽고, 관련 매장·행사·상품 소식을 메시지 아래에 보여 줘요. 내가 쓴 말에서는 관심사(예: 여행, 카페)가 몇 번 나왔는지만 세어 이 기기에 적어 둬요. 대화 내용과 관심사는 서버로 보내지 않아요. 비밀 대화방, 숨긴 방, 건강이나 돈 문제 같은 민감한 말은 보지 않아요. 언제든 끌 수 있어요.';

export interface CtxPrefs {
  on: boolean;
  consentVersion: number;
  consentAt: number;
  ads: boolean;                 // 광고 카드도 받기 (끄면 "관련 정보"만)
  muted: string[];              // 그만 보기 한 카드 분류
}
export const CTX_DEFAULT: CtxPrefs = { on: false, consentVersion: 0, consentAt: 0, ads: true, muted: [] };

export const giveCtxConsent = (p: CtxPrefs, now: number): CtxPrefs => ({ ...p, on: true, consentVersion: CTX_CONSENT_VERSION, consentAt: now });
export const withdrawCtxConsent = (p: CtxPrefs): CtxPrefs => ({ ...p, on: false, consentVersion: 0, consentAt: 0 });
export const muteTopic = (p: CtxPrefs, topic: string): CtxPrefs =>
  (p.muted.includes(topic) ? p : { ...p, muted: [...p.muted, topic].slice(-100) });
export const ctxActive = (p: CtxPrefs) => p.on && p.consentVersion === CTX_CONSENT_VERSION;

/* ── 카드 목록 (서버에서 내려받음, 기기에서 검사) ── */
export type CtxKind = 'ad' | 'info';
export interface CtxEntry {
  id: string;
  kind: CtxKind;
  topic: string;                // food, movie, cafe, travel, fashion, game, auction ...
  words: string[];              // 이 단어가 글에 있으면 후보 (2~20자)
  title: string;
  sub?: string;
  emoji?: string;
  route: string;                // #/stores?q=돈가스, #/events?q=영화, #/live ...
  adultOnly?: boolean;
  until?: number;               // 광고 기간 끝 (ms)
  weight?: number;              // 1~3, 같은 점수일 때 우선
  pair?: string;                // 광고 두 개 비교 중이면 "<비교 번호>:0|1". 기기마다 한쪽만 보인다
}

const ROUTE = /^#\/(live|bid|haggle|results|mybox|play|game|stores|events|nearby|perks|prize|videos|g\/[a-z0-9-]{1,40}|store\/[a-z0-9-]{1,40}|mall\?shop=[a-z0-9]{1,40})(\?q=[^&#]{1,90})?$/;
export const CTX_ORIGIN = 'https://kkakkaba.com/reward/';
const ID = /^[a-z0-9-]{1,40}$/;

/** 내려받은 목록을 검사해 안전한 것만 남긴다. 모양이 틀린 항목은 조용히 버린다. */
export function loadCatalog(raw: unknown, now: number): CtxEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: CtxEntry[] = [];
  for (const r of raw.slice(0, 2000)) {
    if (!r || typeof r !== 'object') continue;
    const e = r as Record<string, unknown>;
    if (typeof e.id !== 'string' || !ID.test(e.id)) continue;
    if (e.kind !== 'ad' && e.kind !== 'info') continue;
    if (typeof e.topic !== 'string' || !ID.test(e.topic)) continue;
    if (typeof e.title !== 'string' || !e.title.trim() || typeof e.route !== 'string' || !ROUTE.test(e.route)) continue;
    if (!Array.isArray(e.words)) continue;
    const words = [...new Set(e.words.filter((w): w is string => typeof w === 'string')
      .map(norm).filter((w) => w.length >= 2 && w.length <= 20))].slice(0, 30);
    if (!words.length) continue;
    if (typeof e.until === 'number' && e.until <= now) continue;
    out.push({
      id: e.id, kind: e.kind, topic: e.topic, words, title: e.title.slice(0, 40),
      sub: typeof e.sub === 'string' ? e.sub.slice(0, 60) : undefined,
      emoji: typeof e.emoji === 'string' ? [...e.emoji].slice(0, 2).join('') : undefined,
      route: e.route, adultOnly: e.adultOnly === true,
      until: typeof e.until === 'number' ? e.until : undefined,
      ...(typeof e.pair === 'string' && /^[0-9a-f]{32}:[01]$/.test(e.pair) && { pair: e.pair }),
      weight: typeof e.weight === 'number' ? Math.min(3, Math.max(1, Math.round(e.weight))) : 1,
    });
  }
  return out;
}

/* ── 이 방·이 사람에게 켜도 되나 ── */
export interface RoomCtx { encrypted: boolean; ttl: boolean; hidden: boolean; kind?: 'dm' | 'group' | 'channel' | 'self' }
export function roomAllows(p: CtxPrefs, room: RoomCtx, band: AgeBand): boolean {
  if (!ctxActive(p) || band === 'child') return false;
  return !room.encrypted && !room.ttl && !room.hidden;
}

/* ── 민감한 글: 카드를 붙이지 않음 ── */
const SENSITIVE = new RegExp([
  '병원', '아파', '아프', '수술', '진단', '암 ', '우울', '약 먹', '임신', '장례', '돌아가셨', '사망', '이혼', '자살', '죽고',
  '대출', '빚', '돈 빌려', '파산', '연체', '도박',
  '대통령', '국회', '선거', '정당', '투표', '탄핵',
  '교회', '성당', '절에', '기도', '하나님', '부처',
  '섹스', '야한', '성인', '술 취',
  'hospital', 'cancer', 'pregnan', 'funeral', 'loan', 'debt', 'election', 'church', 'suicide', 'sex',
].map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i');
export const isSensitive = (text: string) => SENSITIVE.test(text);

/* ── 단어 찾기 ── */
function norm(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}
/** "먹고 싶다", "보러 갈까" 같은 하고 싶은 말이 있으면 점수를 더 준다 */
const INTENT = /(싶|먹자|먹을까|가자|갈까|보자|볼까|사자|살까|사고|땡기|당기|추천|어디|맛집|want|let'?s|craving|where)/i;

export interface CtxMatch { entry: CtxEntry; word: string; score: number }

export function matchText(text: string, catalog: readonly CtxEntry[], p: CtxPrefs, band: AgeBand, now: number): CtxMatch | null {
  if (text.length < 2 || text.length > 500) return null;
  const masked = maskPii(text);
  if (masked.found || isSensitive(text)) return null;
  const t = norm(masked.text);
  if (t.startsWith('/') || /^https?:\/\//.test(t)) return null;   // 명령·링크만 있는 글
  const intent = INTENT.test(t) ? 2 : 0;
  let best: CtxMatch | null = null;
  for (const e of catalog) {
    if (e.until !== undefined && e.until <= now) continue;
    if (e.adultOnly && band !== 'adult') continue;
    if (e.kind === 'ad' && !p.ads) continue;
    if (p.muted.includes(e.topic)) continue;
    for (const w of e.words) {
      if (!hasWord(t, w)) continue;
      const score = w.length + intent + (e.weight ?? 1);
      if (!best || score > best.score || (score === best.score && e.kind === 'ad' && best.entry.kind === 'info')) best = { entry: e, word: w, score }; // 같은 점수면 승인된 광고가 먼저(광고 표시는 늘 붙는다)
    }
  }
  return best;
}
/** 한글은 조사가 붙으니 포함이면 됨("돈가스를"). 영문은 단어 경계로("cafe"가 "cafeteria"에 걸리지 않게). */
function hasWord(t: string, w: string): boolean {
  if (/^[a-z0-9 ]+$/.test(w)) return new RegExp(`(^|[^a-z0-9])${w}([^a-z0-9]|$)`).test(t);
  return t.includes(w);
}

/* ── 너무 자주 보이지 않게 ── */
export interface ShownLog { at: number; id: string; room: string }
export const CTX_LIMITS = { perHour: 6, perRoomGapMs: 3 * 60_000, sameCardMs: 30 * 60_000, perDay: 30 };

export function canShow(log: readonly ShownLog[], id: string, room: string, now: number): boolean {
  const hour = log.filter((l) => now - l.at < 3600_000);
  if (hour.length >= CTX_LIMITS.perHour) return false;
  if (log.filter((l) => now - l.at < 86_400_000).length >= CTX_LIMITS.perDay) return false;
  if (log.some((l) => l.room === room && now - l.at < CTX_LIMITS.perRoomGapMs)) return false;
  if (log.some((l) => l.id === id && now - l.at < CTX_LIMITS.sameCardMs)) return false;
  return true;
}
export const recordShown = (log: readonly ShownLog[], id: string, room: string, now: number): ShownLog[] =>
  [...log.filter((l) => now - l.at < 86_400_000), { at: now, id, room }];

/* ── 메시지 아래 카드 만들기 (보내는 사람·받는 사람 앱 모두 같은 함수) ── */
export interface CtxCard { id: string; label: 'ad' | 'info'; topic: string; title: string; sub?: string; emoji?: string; url: string; word: string }

export interface CtxInput {
  text: string; room: string; roomInfo: RoomCtx; band: AgeBand;
  prefs: CtxPrefs; catalog: readonly CtxEntry[]; log: readonly ShownLog[]; now: number;
  senderBlocked?: boolean;      // 차단한 사람·신고로 가려진 글에는 붙이지 않음
}
export function cardFor(i: CtxInput): { card: CtxCard | null; log: ShownLog[] } {
  const keep = [...i.log];
  if (i.senderBlocked || !roomAllows(i.prefs, i.roomInfo, i.band)) return { card: null, log: keep };
  const m = matchText(i.text, i.catalog, i.prefs, i.band, i.now);
  if (!m || !canShow(i.log, m.entry.id, i.room, i.now)) return { card: null, log: keep };
  const e = m.entry;
  return {
    card: { id: e.id, label: e.kind, topic: e.topic, title: e.title, sub: e.sub, emoji: e.emoji, url: CTX_ORIGIN + e.route, word: m.word },
    log: recordShown(i.log, e.id, i.room, i.now),
  };
}

/** 표시 글자: 광고는 반드시 "광고", 정보는 "관련 정보" */
export const cardBadge = (c: Pick<CtxCard, 'label'>, t: (k: 'ctx.ad' | 'ctx.info') => string) => t(c.label === 'ad' ? 'ctx.ad' : 'ctx.info');

/** 카드를 누르면 열 주소. 우리 주소가 아니면 열지 않는다. */
export function safeOpen(url: string): string | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.origin !== 'https://kkakkaba.com' || u.pathname !== '/reward/' || !ROUTE.test(decodeURIComponent(u.hash))) return null;
  return u.href;
}

/* ── 서버로 올리는 집계 (글·방·사람 없이 카드 번호와 날짜만) ── */
export interface Impression { id: string; day: string; shown: number; clicked: number }
export function tally(list: readonly Impression[], id: string, now: number, clicked = false): Impression[] {
  const day = new Date(now + 9 * 3600_000).toISOString().slice(0, 10);
  const out = list.map((x) => ({ ...x }));
  const hit = out.find((x) => x.id === id && x.day === day);
  if (hit) { if (clicked) hit.clicked++; else hit.shown++; }
  else out.push({ id, day, shown: clicked ? 0 : 1, clicked: clicked ? 1 : 0 });
  return out.slice(-500);
}
/** 올릴 묶음: 하루 지난 것만, 100개씩 */
export const impressionBatch = (list: readonly Impression[], now: number) => {
  const today = new Date(now + 9 * 3600_000).toISOString().slice(0, 10);
  return list.filter((x) => x.day < today).slice(0, 100).map(({ id, day, shown, clicked }) => ({ id, day, shown, clicked }));
};

/** 서버가 없을 때(mock) 쓰는 예시 목록. 실제 목록은 관리자·매장이 등록하고 서버가 내려 준다. */
export const CTX_SAMPLE: CtxEntry[] = [
  { id: 'food-donkatsu', kind: 'info', topic: 'food', words: ['돈가스', '돈까스', '카츠', 'tonkatsu'], title: '근처 돈가스 매장', sub: '오늘 할인권 쓸 수 있는 곳', emoji: '🍽️', route: '#/stores?q=돈가스' },
  { id: 'movie-week', kind: 'info', topic: 'movie', words: ['영화', '극장', '시사회', 'movie'], title: '이번 주 영화·공연', sub: '내 동네 상영·행사', emoji: '🎬', route: '#/events?q=영화' },
  { id: 'cafe-ad-1', kind: 'ad', topic: 'cafe', words: ['커피', '카페', '라떼', 'coffee'], title: '동네 카페 1+1', sub: '포인트로 할인권 받기', emoji: '☕', route: '#/perks' },
  { id: 'auction-live', kind: 'info', topic: 'auction', words: ['경매', '흥정', '싸게'], title: '지금 진행 중인 경매', emoji: '🔨', route: '#/live' },
];
