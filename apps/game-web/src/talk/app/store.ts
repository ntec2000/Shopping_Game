/**
 * 매장 리뷰·단골 도장 · AI 쇼핑 도우미.
 * - 리뷰: 그 매장 도장(방문 인증)이 있는 사람만, 매장마다 30일에 1번. 리뷰에 포인트를 주지 않는다(대가성 후기 방지).
 * - 단골 도장: 매장 계산대 QR(서버 서명, 5분마다 바뀜)을 찍으면 하루 1개. 10개면 매장 쿠폰.
 * - AI 도우미: 질문과 우리 상품 목록만 보낸다(개인정보 가림). 답의 링크는 우리 화면만.
 */
import { kitError } from '../kit/errors.ts';
import { bannedWord, maskPii } from './safety.ts';

export const STAMP_GOAL = 10;
export const STAMP_QR = 'kkbstamp:v1:'; // kkbstamp:v1:<storeId>:<window>:<sig> (서명 확인은 서버)
export function readStampQr(text: string, now: number) {
  if (!text.startsWith(STAMP_QR)) return null;
  const [storeId, win, sig] = text.slice(STAMP_QR.length).split(':');
  if (!storeId || !/^[a-z0-9-]{1,40}$/.test(storeId) || !/^\d{1,12}$/.test(win ?? '') || !/^[A-Za-z0-9_-]{43}$/.test(sig ?? '')) return null;
  const w = Number(win), cur = Math.floor(now / 300_000);
  return w === cur || w === cur - 1 ? { storeId, window: w, sig: sig! } : null; // 5분 창, 앞 창까지 허용
}
export interface Stamp { storeId: string; at: number }
const kday = (ms: number) => Math.floor((ms + 9 * 3_600_000) / 86_400_000);
export function canStamp(list: readonly Stamp[], storeId: string, now: number) {
  return !list.some((s) => s.storeId === storeId && kday(s.at) === kday(now));
}
export function stampCard(list: readonly Stamp[], storeId: string, used: number) {
  const n = list.filter((s) => s.storeId === storeId).length - used * STAMP_GOAL;
  return { count: Math.max(0, n), goal: STAMP_GOAL, reward: n >= STAMP_GOAL };
}

export const REVIEW_TAGS = ['맛있어요', '친절해요', '깨끗해요', '가격이 좋아요', '양이 많아요', '분위기가 좋아요', '주차가 편해요', '재방문할래요'] as const;
export interface Review { storeId: string; author: string; rating: number; tags: string[]; text: string; photos: string[]; at: number }
export function newReview(r: Review, stamps: readonly Stamp[], myReviews: readonly Review[]): Review {
  if (!stamps.some((s) => s.storeId === r.storeId)) throw kitError('invalid', '방문 도장이 있어야 리뷰를 쓸 수 있어요');
  if (myReviews.some((x) => x.storeId === r.storeId && r.at - x.at < 30 * 86_400_000)) throw kitError('limit', '한 매장에 30일마다 1번 쓸 수 있어요', { n: 1 });
  if (!Number.isInteger(r.rating) || r.rating < 1 || r.rating > 5) throw kitError('invalid', '별점이 맞지 않아요');
  const text = r.text.trim().slice(0, 500);
  if (bannedWord(text)) throw kitError('invalid', '올릴 수 없는 내용이 있어요');
  if (r.photos.length > 5 || r.photos.some((u) => !u.startsWith('mxc://'))) throw kitError('uploadOnly', '올린 사진만 붙일 수 있어요');
  return { ...r, text: maskPii(text).text, tags: r.tags.filter((t) => (REVIEW_TAGS as readonly string[]).includes(t)).slice(0, 4) };
}
export function reviewSummary(list: readonly Review[]) {
  if (!list.length) return { count: 0, avg: 0, tags: [] as { tag: string; n: number }[] };
  const tags = new Map<string, number>();
  for (const r of list) for (const t of r.tags) tags.set(t, (tags.get(t) ?? 0) + 1);
  return { count: list.length, avg: Math.round((list.reduce((s, r) => s + r.rating, 0) / list.length) * 10) / 10,
    tags: [...tags].map(([tag, n]) => ({ tag, n })).sort((a, b) => b.n - a.n).slice(0, 5) };
}

/* ── AI 쇼핑 도우미 ── */
export interface CatalogItem { id: string; name: string; price: number; category: string; storeId?: string }
export function assistantRequest(question: string, catalog: readonly CatalogItem[], lang = 'ko') {
  const q = maskPii(question.replace(/\s+/g, ' ').trim()).text.slice(0, 300);
  if (q.length < 2) throw kitError('required', '무엇을 찾는지 적어 주세요');
  const words = q.toLowerCase().split(' ').filter((w) => w.length > 1);
  const score = (c: CatalogItem) => words.reduce((s, w) => s + (c.name.toLowerCase().includes(w) ? 2 : 0) + (c.category.toLowerCase().includes(w) ? 1 : 0), 0);
  const items = [...catalog].map((c) => ({ c, s: score(c) })).sort((a, b) => b.s - a.s).slice(0, 40).map(({ c }) => ({ id: c.id, name: c.name.slice(0, 60), price: c.price, category: c.category }));
  return { question: q, lang, items, rules: '목록에 있는 상품만 추천, 가격은 목록 그대로, 3개 이하, 각 한 줄 이유' };
}
/** AI 답에서 우리 상품 id만 남긴다(없는 상품·외부 링크는 버림) */
export function assistantPicks(answer: { picks?: { id?: unknown; why?: unknown }[] }, catalog: readonly CatalogItem[]) {
  const byId = new Map(catalog.map((c) => [c.id, c]));
  return (answer.picks ?? []).filter((p) => typeof p.id === 'string' && byId.has(p.id)).slice(0, 3)
    .map((p) => ({ item: byId.get(p.id as string)!, why: String(p.why ?? '').replace(/https?:\/\/\S+/g, '').slice(0, 80) }));
}
