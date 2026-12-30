/**
 * 대화 목록, 쇼핑 추천 칸, 받은 메시지 아래에 붙는 맞춤 소식·광고 카드. 회원이 '좋아하는 것'에서 직접 고른 관심사로만 고른다.
 *
 * 개인정보 원칙 (바꾸면 안 됨, 2026-12-26 사용자 결정):
 * - 대화 글은 서버에서도 기기에서도 광고를 고르는 데 쓰지 않는다. 그래서 이 파일의 함수는 글을 받지 않는다.
 * - 카드 목록을 통째로 내려받아 기기에서 고른다. 고른 관심사는 서버로 보내지 않는다.
 *   서버로 올리는 것은 "어떤 카드를 몇 번 보여 줬나"뿐(글·방·상대·관심사 X).
 * - 처음에는 꺼져 있다. 동의해야 켜지고, 언제든 끈다. 보낸 사람 화면에는 붙이지 않는다.
 * - 비밀(종단 암호화) 대화방, 사라지는 메시지 방, 숨긴 방, 14세 미만에게는 꺼진다.
 * - 광고 카드에는 "광고", 정보 카드에는 "관련 정보"를 꼭 붙인다(표시광고법).
 * - 링크는 우리 앱 화면(kkakkaba.com/reward/#/...)만 연다.
 */
import type { AgeBand } from './safety.ts';

export const CTX_CONSENT_VERSION = 4; // 4: 보이는 곳에 대화 목록과 쇼핑몰이 늘었다. 3: 대화 글을 읽지 않고 직접 고른 관심사로만 고른다. 옛 동의는 다시 묻는다
export const CTX_CONSENT_TEXT =
  '좋아하는 것에서 직접 고른 관심사에 맞는 매장·행사·상품 소식과 광고를 대화 목록, 쇼핑몰, 받은 메시지 아래에 보여 줘요. 대화 내용은 읽지 않아요. 고른 관심사는 이 기기에만 두고 서버로 보내지 않아요. 비밀 대화방과 숨긴 방에는 보이지 않아요. 언제든 끌 수 있어요.';

export interface CtxPrefs {
  on: boolean;
  consentVersion: number;
  consentAt: number;
  ads: boolean;                 // 광고 카드도 받기 (끄면 "관련 정보"만)
  muted: string[];              // 그만 보기 한 카드 분류. 가게 광고는 분류가 모두 'shop'이라 카드 번호로 적는다
}
export const CTX_DEFAULT: CtxPrefs = { on: false, consentVersion: 0, consentAt: 0, ads: true, muted: [] };

export const giveCtxConsent = (p: CtxPrefs, now: number): CtxPrefs => ({ ...p, on: true, consentVersion: CTX_CONSENT_VERSION, consentAt: now });
export const withdrawCtxConsent = (p: CtxPrefs): CtxPrefs => ({ ...p, on: false, consentVersion: 0, consentAt: 0 });
export const muteTopic = (p: CtxPrefs, topic: string): CtxPrefs =>
  (p.muted.includes(topic) ? p : { ...p, muted: [...p.muted, topic].slice(-100) });
/** 그만 보기에 적을 값: 가게 광고 하나를 닫았다고 다른 가게 광고까지 꺼지지 않게 */
export const muteKey = (e: { id: string; topic: string }) => (e.topic === 'shop' ? e.id : e.topic);
export const ctxActive = (p: CtxPrefs) => p.on && p.consentVersion === CTX_CONSENT_VERSION;

/* ── 카드 목록 (서버에서 내려받음, 기기에서 검사) ── */
export type CtxKind = 'ad' | 'info';
export interface CtxEntry {
  id: string;
  kind: CtxKind;
  topic: string;                // food, movie, cafe, travel, fashion, game, auction ...
  words: string[];              // 회원이 고른 관심사의 낱말과 같으면 후보 (2~20자)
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

function norm(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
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

/* ── 메시지 아래 카드 만들기 ── */
export interface CtxCard { id: string; label: 'ad' | 'info'; topic: string; title: string; sub?: string; emoji?: string; url: string }

export interface CtxInput {
  room: string; roomInfo: RoomCtx; band: AgeBand; prefs: CtxPrefs; log: readonly ShownLog[]; now: number;
  /** 고른 관심사에 맞는 카드(likes.ts의 forMe). 앞에 있을수록 먼저 */
  picks: readonly CtxEntry[];
}
export function cardFor(i: CtxInput): { card: CtxCard | null; log: ShownLog[] } {
  const e = roomAllows(i.prefs, i.roomInfo, i.band) ? i.picks.find((x) => canShow(i.log, x.id, i.room, i.now)) : undefined;
  if (!e) return { card: null, log: [...i.log] };
  return { card: { id: e.id, label: e.kind, topic: e.topic, title: e.title, sub: e.sub, emoji: e.emoji, url: CTX_ORIGIN + e.route }, log: recordShown(i.log, e.id, i.room, i.now) };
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
  { id: 'c-sample-jam', kind: 'ad', topic: 'shop', words: ['맛집', '빵집', '집밥'], title: '[예시] 아침 빵에 바르는 딸기잼', sub: '예시 잼가게 · 9,900원', emoji: '🍓', route: '#/mall?shop=ms1' },
  { id: 'c-sample-pet', kind: 'ad', topic: 'shop', words: ['강아지', '고양이'], title: '[예시] 우리 강아지 산책 가방', sub: '예시 공방 · 동네에서 만들어요', emoji: '🐶', route: '#/mall?shop=ms2' },
  { id: 'c-sample-wear', kind: 'ad', topic: 'shop', words: ['패션', '인테리어'], title: '[예시] 빨수록 부드러운 린넨 앞치마', sub: '예시 공방 · 27,000원', emoji: '👗', route: '#/mall?shop=ms2' },
];
