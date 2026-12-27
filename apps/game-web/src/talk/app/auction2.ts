/**
 * 해외 경매 방식 (우리 디자인·이름으로). 실제 판정·낙찰은 서버가 같은 규칙으로 다시 계산한다(Codex, packages/engine와 같은 정수 규칙).
 * 역경매(Priceline) · 최저 유일가 · 봉인 입찰 · 두 번째 가격(자동 입찰) · 캔디(마감 숨김) · 갑작스러운 마감(Whatnot)
 * 사고팔기 호가 맞추기(StockX)·가격 그래프 · 주제별 큐레이션(Catawiki) · 질문 댓글·막판 연장(Bring a Trailer)
 * 즉시 구매가·평가 낮은 사람 입찰 막기(Yahoo Japan)
 * 지키는 것: 입찰은 무료(입찰마다 돈·포인트를 내는 페니 경매 X). 낙찰가는 매장 할인권 가격이고 결제는 매장에서. 19세 미만 입찰 불가(safety.ts).
 */
import { kitError } from '../kit/errors.ts';

export interface Bid { user: string; amount: number; at: number }
const int = (n: number, what = '금액') => { if (!Number.isInteger(n) || n < 0) throw kitError('invalid', `${what}이 맞지 않아요`); return n; };

/* ── 역경매 (Name Your Price): 사는 사람이 가격을 부르고 매장이 받거나 거절. 같은 상품 하루 3번, 정가의 30% 미만은 못 부름 ── */
export function nameYourPrice(list: number, offer: number, myOffersToday: number, floorPct = 30) {
  int(offer);
  if (myOffersToday >= 3) throw kitError('limit', '같은 상품에 하루 3번까지 부를 수 있어요', { n: 3 });
  if (offer < Math.ceil((list * floorPct) / 100)) throw kitError('invalid', `정가의 ${floorPct}% 이상으로 불러 주세요`);
  if (offer >= list) throw kitError('invalid', '정가보다 낮게 불러 주세요');
  return { offer, pct: Math.round((1 - offer / list) * 100) };
}
/** 매장이 미리 정한 "받을 수 있는 최저가" 이상이면 자동 수락 (매장 비밀값, 서버만 앎) */
export const autoAccept = (offer: number, storeMin: number) => offer >= storeMin;

/* ── 최저 유일가: 아무도 겹치지 않은 가장 낮은 가격이 이김. 한 사람 5번까지, 10원 단위. 같으면 먼저 쓴 사람 ── */
export const LUB = { maxBids: 5, step: 10 } as const;
export function lubBid(mine: readonly Bid[], amount: number, min: number, max: number) {
  int(amount);
  if (mine.length >= LUB.maxBids) throw kitError('limit', `한 사람 ${LUB.maxBids}번까지예요`, { n: LUB.maxBids });
  if (amount % LUB.step || amount < min || amount > max) throw kitError('invalid', `${min}~${max}원, ${LUB.step}원 단위로 써 주세요`);
  if (mine.some((b) => b.amount === amount)) throw kitError('invalid', '이미 쓴 가격이에요');
  return amount;
}
export function lubWinner(bids: readonly Bid[]) {
  const count = new Map<number, number>();
  for (const b of bids) count.set(b.amount, (count.get(b.amount) ?? 0) + 1);
  const uniq = bids.filter((b) => count.get(b.amount) === 1).sort((a, b) => a.amount - b.amount || a.at - b.at);
  return uniq[0] ?? null;
}
/** 진행 중 힌트: 내 가격이 지금 "유일"인지, "겹침"인지만 알려 준다(남의 가격은 안 보임) */
export const lubHint = (bids: readonly Bid[], mine: number) => (bids.filter((b) => b.amount === mine).length === 1 ? 'unique' : 'taken');

/* ── 봉인 입찰: 남의 가격을 못 보고 한 번만. 마감 뒤 한꺼번에 공개. 기기에서 미리 "해시 약속"을 보내 서버도 마감 전엔 모름 ── */
export async function sealCommit(amount: number, salt: string) {
  int(amount);
  if (!/^[A-Za-z0-9_-]{16,}$/.test(salt)) throw kitError('invalid', '봉인 값이 맞지 않아요');
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${amount}:${salt}`));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export async function sealReveal(commit: string, amount: number, salt: string) { return (await sealCommit(amount, salt)) === commit; }
/** 공개 뒤 순위: 공개하지 않은 봉인은 무효 */
export const sealedRank = (revealed: readonly Bid[]) => [...revealed].sort((a, b) => b.amount - a.amount || a.at - b.at);

/* ── 두 번째 가격 (eBay 자동 입찰): 가장 높게 쓴 사람이 이기고, 두 번째 최고가 + 한 단계만 낸다(자기 최고가는 넘지 않음) ── */
export function secondPrice(maxBids: readonly Bid[], start: number, step: number) {
  const best = new Map<string, Bid>();
  for (const b of maxBids) { const p = best.get(b.user); if (!p || b.amount > p.amount) best.set(b.user, b); }
  const s = [...best.values()].sort((a, b) => b.amount - a.amount || a.at - b.at);
  if (!s.length || s[0]!.amount < start) return null;
  const price = s.length === 1 ? start : Math.min(s[0]!.amount, s[1]!.amount + step);
  return { winner: s[0]!.user, price, others: s.length - 1 };
}

/* ── 캔디 경매: 공지한 시간대(예: 20:00~20:10) 안 어느 순간 끝난다. 끝나는 순간은 시작 전에 서버가 정하고 해시만 공개, 끝나면 공개해 검증 ──
 * 입찰이 무료라 사행성이 아니며, 끝 시각은 미리 정해 바꿀 수 없다. */
export async function candyEnd(windowStart: number, windowEnd: number, seed: string) {
  if (windowEnd <= windowStart || windowEnd - windowStart > 3600_000) throw kitError('invalid', '시간대는 1시간 안이에요');
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(seed)));
  const x = ((h[0]! << 24) | (h[1]! << 16) | (h[2]! << 8) | h[3]!) >>> 0;
  return windowStart + (x % (windowEnd - windowStart));
}
/** 끝 시각보다 늦게 들어온 입찰은 무효 */
export const validBefore = (bids: readonly Bid[], end: number) => bids.filter((b) => b.at < end);

/* ── 갑작스러운 마감 (Whatnot Sudden Death): 마지막 입찰 뒤 N초 안에 아무도 안 부르면 끝. 최대 길이는 있다 ── */
export function suddenDeath(bids: readonly Bid[], start: number, quietSec: number, maxSec: number, now: number) {
  const last = bids.length ? Math.max(...bids.map((b) => b.at)) : start;
  const end = Math.min(last + quietSec * 1000, start + maxSec * 1000);
  return { end, over: now >= end, left: Math.max(0, end - now) };
}

/* ── 막판 연장 (Bring a Trailer): 마감 2분 안에 입찰이 오면 2분 연장. 연장 횟수 상한 ── */
export function antiSnipe(end: number, bidAt: number, windowMs = 120_000, addMs = 120_000, extended = 0, maxExt = 30) {
  if (bidAt >= end) throw kitError('expired', '이미 끝났어요');
  return end - bidAt <= windowMs && extended < maxExt ? { end: Math.max(end, bidAt + addMs), extended: extended + 1 } : { end, extended };
}

/* ── 즉시 구매가 (Yahoo Japan): 즉시가로 바로 끝. 입찰이 즉시가에 닿으면 즉시가로 낙찰 ── */
export function buyNow(current: number, buyNowPrice: number, bid: number) {
  if (bid >= buyNowPrice) return { ended: true, price: buyNowPrice };
  if (current >= buyNowPrice) throw kitError('expired', '이미 즉시가에 팔렸어요');
  return { ended: false, price: bid };
}
/** 평가 낮은 사람 막기: 매장이 정한 최소 거래 평가·노쇼 횟수 */
export function bidderAllowed(rep: { score: number; noShows90d: number; trades: number }, rule: { minScore: number; maxNoShows: number; newOk: boolean }) {
  if (rep.trades === 0) return rule.newOk;
  return rep.score >= rule.minScore && rep.noShows90d <= rule.maxNoShows;
}

/* ── 사고팔기 호가 맞추기 (StockX): 할인권 "사고 싶은 값"과 "팔고 싶은 값"이 맞으면 자동 거래.
 * 우리 앱에서는 포인트로 받은 매장 할인권을 다른 회원과 포인트로 바꾸는 것만(현금 X). 체결가는 먼저 걸어 둔 쪽 값.
 * 할인권 되팔기가 현금 거래로 번질 수 있어 법률 확인 전까지 꺼 둔다(ORDER_BOOK_ENABLED). 가격 그래프는 켜 둠. ── */
export const ORDER_BOOK_ENABLED = false;
export interface Order { id: string; user: string; side: 'buy' | 'sell'; price: number; at: number }
export function matchOrders(book: readonly Order[], incoming: Order) {
  int(incoming.price, '포인트');
  const opp = book.filter((o) => o.side !== incoming.side && o.user !== incoming.user
    && (incoming.side === 'buy' ? o.price <= incoming.price : o.price >= incoming.price));
  opp.sort((a, b) => (incoming.side === 'buy' ? a.price - b.price : b.price - a.price) || a.at - b.at);
  const hit = opp[0];
  if (!hit) return { trade: null, book: [...book, incoming] };
  return { trade: { buyer: incoming.side === 'buy' ? incoming.user : hit.user, seller: incoming.side === 'sell' ? incoming.user : hit.user, price: hit.price }, book: book.filter((o) => o.id !== hit.id) };
}
export const spread = (book: readonly Order[]) => {
  const bid = Math.max(-Infinity, ...book.filter((o) => o.side === 'buy').map((o) => o.price));
  const ask = Math.min(Infinity, ...book.filter((o) => o.side === 'sell').map((o) => o.price));
  return { highestBid: Number.isFinite(bid) ? bid : null, lowestAsk: Number.isFinite(ask) ? ask : null };
};

/* ── 가격 그래프: 지난 낙찰가를 날짜별 최저·평균·최고로 (ui/pricechart.ts에 넘김) ── */
export function priceSeries(sales: readonly { price: number; at: number }[], days = 30, now = Date.now()) {
  const DAY = 86_400_000, KST = 9 * 3600_000, today = Math.floor((now + KST) / DAY), m = new Map<number, number[]>();
  for (const s of sales) { const d = Math.floor((s.at + KST) / DAY); if (today - d < days) (m.get(d) ?? m.set(d, []).get(d)!).push(s.price); }
  return [...m].sort((a, b) => a[0] - b[0]).map(([d, p]) => ({ day: d, min: Math.min(...p), avg: Math.round(p.reduce((s, n) => s + n, 0) / p.length), max: Math.max(...p), n: p.length }));
}

/* ── 주제별 큐레이션 (Catawiki): 운영진이 매주 주제를 정해 상품을 묶는다 ── */
export interface Theme { id: string; title: string; week: number; items: string[]; curator: string }
export function theme(title: string, items: readonly string[], curator: string, curatorPower: number, week: number): Theme {
  if (curatorPower < 50) throw kitError('ownerOnly', '운영진만 주제 경매를 열 수 있어요');
  const t = title.normalize('NFKC').trim().slice(0, 30);
  if (!t) throw kitError('required', '주제를 넣어 주세요');
  if (items.length < 3 || items.length > 30) throw kitError('limit', '상품은 3~30개예요', { n: 30 });
  return { id: `${week}-${t}`, title: t, week, items: [...new Set(items)], curator };
}

/* ── 질문 댓글 (Bring a Trailer): 입찰 기록과 질문·답을 시간순으로 한 줄에 ── */
export function auctionTimeline(bids: readonly Bid[], qa: readonly { user: string; text: string; at: number; seller?: boolean }[], hideAmounts = false) {
  return [...bids.map((b) => ({ at: b.at, kind: 'bid' as const, user: b.user, text: hideAmounts ? '입찰' : `${b.amount.toLocaleString('ko-KR')}원` })),
    ...qa.map((q) => ({ at: q.at, kind: q.seller ? 'answer' as const : 'question' as const, user: q.user, text: q.text.normalize('NFKC').slice(0, 300) }))]
    .sort((a, b) => a.at - b.at);
}

/* ── 방송 예고·판매자 팔로우 (Whatnot) ── 팔로우한 매장의 라이브 경매 시작 10분 전 알림 */
export const followAlerts = (shows: readonly { storeId: string; start: number; title: string }[], follows: readonly string[], now: number) =>
  shows.filter((s) => follows.includes(s.storeId) && s.start > now).map((s) => ({ at: s.start - 10 * 60_000, text: `📺 ${s.title} 곧 시작` }));
