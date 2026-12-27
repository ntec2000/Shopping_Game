/**
 * 중고 거래·나눔. 앱은 돈을 받지 않는다(직거래·계좌이체는 당사자끼리). 흥정은 1:1 톡에서 가격 제안 카드로.
 * - 청소년(만 19세 미만)은 글쓰기 불가(safety.allowed). 금지 품목·금지 낱말 막기, 개인정보 가리기.
 * - 상태: 판매중 → 예약중 → 거래완료 (되돌리기는 예약중→판매중만)
 */
import { kitError } from '../kit/errors.ts';
import { BANNED_CATEGORIES, bannedWord, maskPii } from './safety.ts';

export const CATEGORIES = ['digital', 'appliance', 'furniture', 'kids', 'clothes', 'beauty', 'sports', 'hobby', 'books', 'food-sealed', 'plants', 'etc'] as const;
export type Category = (typeof CATEGORIES)[number];
export type Status = 'selling' | 'reserved' | 'sold';
export type Kind = 'sell' | 'want'; export type Way = 'meet' | 'ship' | 'both';
export interface Listing { id: string; seller: string; title: string; body: string; price: number; category: Category; photos: string[]; dong: string; status: Status; createdAt: number; kind?: Kind; way?: Way; was?: number }
export const WAYS: Record<Way, string> = { meet: '만나서', ship: '택배', both: '만나서·택배' };
export const MAX_PRICE = 100_000_000;

export function newListing(x: Omit<Listing, 'status' | 'createdAt'>, now: number): Listing {
  if ((BANNED_CATEGORIES as readonly string[]).includes(x.category) || !(CATEGORIES as readonly string[]).includes(x.category)) throw kitError('invalid', '거래할 수 없는 품목이에요');
  if (!Number.isInteger(x.price) || x.price < 0 || x.price > MAX_PRICE) throw kitError('invalid', '가격이 맞지 않아요');
  const kind: Kind = x.kind === 'want' ? 'want' : 'sell', way: Way = x.way === 'ship' || x.way === 'both' ? x.way : 'meet';
  if ((kind === 'sell' && !x.photos.length) || x.photos.length > 10 || x.photos.some((u) => !u.startsWith('mxc://'))) throw kitError('uploadOnly', kind === 'want' ? '사진은 10장까지예요' : '사진 1~10장을 올려 주세요'); // 구해요는 사진 없이도
  const title = x.title.replace(/\s+/g, ' ').trim().slice(0, 40), body = x.body.trim().slice(0, 2000);
  if (!title || !body) throw kitError('required', '제목과 내용을 넣어 주세요');
  const bad = bannedWord(`${title} ${body}`, true);
  if (bad) throw kitError('invalid', `거래할 수 없는 품목이에요: ${bad}`);
  return { ...x, kind, way, title: maskPii(title).text, body: maskPii(body).text, status: 'selling', createdAt: now };
}
/** 값 내림: 판매 중인 글만, 지금 값보다 낮게만. 올리기는 받지 않는다(낚시 방지) */
export function lowerPrice(l: Listing, to: unknown, by: string): Listing {
  if (by !== l.seller || l.status === 'sold' || typeof to !== 'number' || !Number.isInteger(to) || to < 0 || to >= l.price) return l;
  return { ...l, was: l.was ?? l.price, price: to };
}
export const priceLabel = (p: number) => (p === 0 ? '나눔' : `${p.toLocaleString('ko-KR')}원`);
const NEXT: Record<Status, Status[]> = { selling: ['reserved', 'sold'], reserved: ['selling', 'sold'], sold: [] };
export function setStatus(l: Listing, to: Status, by: string): Listing {
  if (by !== l.seller) throw kitError('ownerOnly', '판매자만 바꿀 수 있어요');
  if (!NEXT[l.status].includes(to)) throw kitError('invalid', '바꿀 수 없는 상태예요');
  return { ...l, status: to };
}

/* 톡 흥정: 가격 제안 → 수락/거절. 같은 거래에서 제안은 한 사람당 하루 5번 */
export const OFFER = 'com.kkakkabatalk.offer';
export function offerContent(l: Listing, price: number, myOffersToday: number) {
  if (l.status !== 'selling') throw kitError('expired', '이미 예약·판매된 물건이에요');
  if (l.price === 0) throw kitError('invalid', '나눔은 가격 제안이 없어요');
  if (!Number.isInteger(price) || price <= 0 || price > l.price) throw kitError('invalid', '제안 가격이 맞지 않아요');
  if (myOffersToday >= 5) throw kitError('limit', '오늘은 5번까지 제안할 수 있어요', { n: 5 });
  return { msgtype: 'm.notice', body: `💬 ${l.title} ${price.toLocaleString('ko-KR')}원에 살 수 있을까요?`, [OFFER]: { listingId: l.id, price, action: 'offer' } };
}
export const offerReply = (listingId: string, price: number, accept: boolean) =>
  ({ msgtype: 'm.notice', body: accept ? `✅ ${price.toLocaleString('ko-KR')}원 좋아요` : '🙏 이 가격은 어려워요', [OFFER]: { listingId, price, action: accept ? 'accept' : 'decline' } });
export const SAFE_TIPS = ['사람 많은 곳에서 직접 만나 거래해요', '물건을 확인한 뒤 돈을 보내요', '선입금·택배 거래를 요구하면 의심해요', '앱 밖 메신저로 옮기자는 말은 조심해요'];

/* 거래 후기: 거래완료 뒤 구매자·판매자만, 한 번씩 */
export const MANNER_TAGS = ['약속을 잘 지켜요', '친절해요', '응답이 빨라요', '설명과 같아요', '시간 약속을 안 지켰어요', '불친절해요'] as const;
export function tradeReview(l: Listing, me: string, buyer: string, tags: string[], done: readonly string[]) {
  if (l.status !== 'sold') throw kitError('invalid', '거래가 끝난 뒤 남길 수 있어요');
  if (me !== l.seller && me !== buyer) throw kitError('ownerOnly', '거래한 사람만 남길 수 있어요');
  if (done.includes(me)) throw kitError('limit', '후기는 한 번만 남길 수 있어요', { n: 1 });
  const ok = tags.filter((t) => (MANNER_TAGS as readonly string[]).includes(t)).slice(0, 3);
  if (!ok.length) throw kitError('required', '하나 이상 골라 주세요');
  return { listingId: l.id, from: me, to: me === l.seller ? buyer : l.seller, tags: ok };
}

/** 거래 후기: 팔린 물건의 판매자와 그때 정한 구매자만, 한 사람이 한 번. 조작된 후기는 세지 않는다 */
export const TRADE_REVIEW = 'com.kkakkabatalk.tradereview';
export const GOOD_TAGS: readonly string[] = MANNER_TAGS.slice(0, 4);
export interface Sold { event: string; seller: string; buyer: string }
export function tradeScores(sold: readonly Sold[], reviews: readonly { sender: string; event: unknown; tags: unknown }[]) {
  const by = new Map(sold.map((s) => [s.event, s])), seen = new Set<string>(), out = new Map<string, { good: number; bad: number; tags: Map<string, number> }>();
  for (const r of reviews) {
    const s = by.get(String(r.event)), k = `${String(r.event)}|${r.sender}`; if (!s || s.seller === s.buyer || seen.has(k) || (r.sender !== s.seller && r.sender !== s.buyer)) continue;
    const tags = [...new Set(Array.isArray(r.tags) ? r.tags : [])].filter((t): t is string => (MANNER_TAGS as readonly unknown[]).includes(t)).slice(0, 3); if (!tags.length) continue;
    seen.add(k); const to = r.sender === s.seller ? s.buyer : s.seller, x = out.get(to) ?? out.set(to, { good: 0, bad: 0, tags: new Map() }).get(to)!;
    if (tags.every((t) => GOOD_TAGS.includes(t))) x.good++; else x.bad++;
    for (const t of tags) x.tags.set(t, (x.tags.get(t) ?? 0) + 1);
  }
  return out;
}
/** 매너 온도: 36.5도에서 시작해 0~99도. 두 사람이 모두 후기를 남긴 거래만 센다(보복·자작 후기 막기). 아직 없으면 36.5 */
export function mannerTemp(sold: readonly Sold[], reviews: readonly { sender: string; event: unknown; tags: unknown }[], user: string): number {
  const by = (s: Sold, who: string) => reviews.some((r) => r.event === s.event && r.sender === who), s = tradeScores(sold.filter((x) => by(x, x.seller) && by(x, x.buyer)), reviews).get(user);
  return Math.round(Math.min(99, Math.max(0, 36.5 + (s ? s.good * 0.5 - s.bad : 0))) * 10) / 10;
}
/** 끌어올리기는 하루 한 번. 자주 보낸 것은 세지 않는다 */
export function bumpedAt(created: number, bumps: readonly number[]) {
  let at = created; for (const t of [...bumps].sort((a, b) => a - b)) if (t - at >= 86_400_000) at = t; return at;
}
export interface MarketQuery { text: string; category: string; sort: 'new' | 'low' | 'high'; open: boolean; free: boolean; liked: ReadonlySet<string> | null; want?: boolean }
export function findListings<T extends { event: string; at: number; listing: Listing }>(list: readonly T[], q: MarketQuery): T[] {
  const t = q.text.trim().toLowerCase();
  return list.filter(({ listing: l, event }) => (!q.open || l.status !== 'sold') && (!q.want || l.kind === 'want') && (!q.free || l.price === 0 && l.kind !== 'want') && (!q.category || l.category === q.category) && (!q.liked || q.liked.has(event)) && (!t || `${l.title} ${l.body} ${l.dong}`.toLowerCase().includes(t)))
    .sort((a, b) => q.sort === 'low' ? a.listing.price - b.listing.price : q.sort === 'high' ? b.listing.price - a.listing.price : b.at - a.at);
}
