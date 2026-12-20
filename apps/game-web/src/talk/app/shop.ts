/**
 * 가게 톡의 규칙: 가게 소개, 오늘의 특가와 공동구매, 예약과 견적. 화면과 서버는 모른다.
 * 앱은 돈을 받지 않는다. 결제는 가게에서 한다.
 */
import { kitError } from '../kit/errors.ts';
import { isCourier, isNo, cleanNo, type Courier } from './parcel.ts';
import { bannedWord, maskPii } from './safety.ts';

export const SHOP = 'com.kkakkabatalk.shop', SHOP_IN = 'com.kkakkabatalk.shop_in', SHOP_DEAL = 'com.kkakkabatalk.shop_deal', SHOP_REVIEW = 'com.kkakkabatalk.shop_review', SHOP_DONE = 'com.kkakkabatalk.shop_done', SHOP_GIFT = 'com.kkakkabatalk.shop_gift', ORDER = 'com.kkakkabatalk.order';
export const CATS = { food: '음식', truck: '푸드트럭', market: '전통시장', move: '이사·인테리어', repair: '수리·청소', sport: '운동·수업', home: '부동산', beauty: '미용', car: '렌터카', stay: '숙소', etc: '그 밖' } as const;
export type Cat = keyof typeof CATS;
const MIN = 60_000, DAY = 86_400_000, MAX_WON = 1_000_000_000;
type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => v && typeof v === 'object' && !Array.isArray(v) ? v as Raw : {};
const txt = (v: unknown, n: number) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, n) : '';
const int = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const okId = (v: unknown): v is string => typeof v === 'string' && /^[\w.-]{1,100}$/.test(v) && !/^(__proto__|constructor|prototype)$/.test(v);

export interface Goods { name: string; price: number }
export interface Faq { q: string; a: string }
/** goal이 있으면 공동구매: 그 인원이 모여야 예약할 수 있다 */
export interface Deal { id: string; title: string; was: number; now: number; until: number; left: number; goal: number; way: Way }
export type Way = 'pickup' | 'visit' | 'delivery';
/** 배달·택배: 최소 주문 금액과 배달팁. 배달은 가게가 직접 한다 */
export interface Dlv { min: number; tip: number }
const readDlv = (v: unknown): Dlv | null => { const d = obj(v); return int(d.min, 0, MAX_WON) && int(d.tip, 0, 1_000_000) ? { min: d.min, tip: d.tip } : null; };
export interface Shop { cat: Cat; area: string; hours: string; about: string; quote: boolean; goods: Goods[]; faq: Faq[]; deals: Deal[]; closed: boolean; dlv: Dlv | null }

/** 받은 가게 정보를 믿지 않고 다시 고른다 */
export function readShop(v: unknown): Shop | null {
  const s = obj(v); if (typeof s.cat !== 'string' || !Object.hasOwn(CATS, s.cat)) return null;
  const list = (x: unknown, n: number) => (Array.isArray(x) ? x : []).slice(0, n).map(obj);
  return { cat: s.cat as Cat, area: txt(s.area, 40), hours: txt(s.hours, 80), about: txt(s.about, 300), quote: s.quote === true, closed: s.closed === true, dlv: readDlv(s.dlv),
    goods: list(s.goods, 30).map((g) => ({ name: txt(g.name, 40), price: g.price as number })).filter((g) => g.name && int(g.price, 0, MAX_WON)),
    faq: list(s.faq, 10).map((f) => ({ q: txt(f.q, 40), a: txt(f.a, 300) })).filter((f) => f.q && f.a),
    deals: list(s.deals, 10).filter((d) => okId(d.id) && txt(d.title, 40) && int(d.was, 1, MAX_WON) && int(d.now, 0, d.was as number) && int(d.until, 0, 8e15) && int(d.left, 0, 9999) && int(d.goal, 0, 500))
      .map((d) => ({ id: d.id as string, title: txt(d.title, 40), was: d.was as number, now: d.now as number, until: d.until as number, left: d.left as number, goal: d.goal as number, way: d.way === 'visit' ? 'visit' : 'pickup' })) };
}
/** 개인정보를 가리고, 쓸 수 없는 말과 팔 수 없는 물건을 막는다 */
export function clean(text: string, n: number, need = ''): string {
  const t = txt(text, n); if (!t && need) throw kitError('required', need);
  if (bannedWord(t) || bannedWord(t, true)) throw kitError('invalid', '쓸 수 없는 말이나 팔 수 없는 물건이 있어요.');
  return maskPii(t).text.slice(0, n);
}
/** "이름 가격" 한 줄씩 */
export function parseGoods(text: string): Goods[] {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 30).map((l) => {
    const m = /^(.{1,40}?)\s+([\d,]{1,13})\s*원?$/.exec(l); if (!m) throw kitError('invalid', '메뉴는 한 줄에 하나씩 "이름 가격"으로 적어 주세요. 예: 비빔밥 8000');
    const price = Number(m[2]!.replaceAll(',', '')); if (!int(price, 0, MAX_WON)) throw kitError('invalid', '가격을 다시 확인해 주세요.');
    return { name: clean(m[1]!, 40, '메뉴 이름을 적어 주세요.'), price };
  });
}
/** "질문 = 답" 한 줄씩 */
export function parseFaq(text: string): Faq[] {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 10).map((l) => {
    const i = l.indexOf('='); if (i < 1 || !l.slice(i + 1).trim()) throw kitError('invalid', '자주 묻는 질문은 한 줄에 하나씩 "질문 = 답"으로 적어 주세요.');
    return { q: clean(l.slice(0, i), 40), a: maskPhoneOnly(l.slice(i + 1)) };
  });
}
/** 가게 답에는 가게 전화번호를 적을 수 있다. 쓸 수 없는 말만 막는다 */
const maskPhoneOnly = (t: string) => { const a = txt(t, 300); if (bannedWord(a)) throw kitError('invalid', '쓸 수 없는 말이나 팔 수 없는 물건이 있어요.'); return a; };

export function newDeal(x: { id: string; title: string; was: number; off: number; until: number; left: number; goal: number; way: Way }, now: number): Deal {
  const title = clean(x.title, 40, '무엇을 파는지 적어 주세요.');
  if (!int(x.was, 100, MAX_WON)) throw kitError('invalid', '원래 가격은 100원 이상으로 적어 주세요.');
  if (!int(x.off, 1, 90)) throw kitError('invalid', '할인은 1%부터 90%까지예요.');
  if (!int(x.left, 0, 9999)) throw kitError('invalid', '수량은 0부터 9999까지예요.');
  if (x.goal !== 0 && !int(x.goal, 2, 500)) throw kitError('invalid', '공동구매 인원은 2명부터 500명까지예요.');
  if (!(x.until >= now + 10 * MIN && x.until <= now + 14 * DAY)) throw kitError('invalid', '마감은 10분 뒤부터 14일 안으로 정해 주세요.');
  return { id: x.id, title, was: x.was, now: Math.round(x.was * (100 - x.off) / 1000) * 10, until: x.until, left: x.left, goal: x.goal, way: x.way };
}
export const offOf = (d: Deal) => Math.round((1 - d.now / d.was) * 100);
export const liveDeals = (s: Shop, now: number) => s.closed ? [] : s.deals.filter((d) => d.until > now).sort((a, b) => a.until - b.until);
/** 광고 알림을 보내도 되는 때인지: 한국 시각 아침 8시부터 밤 9시까지 (정보통신망법 제50조) */
export const dayTime = (now: number) => { const h = new Date(now + 9 * 3_600_000).getUTCHours(); return h >= 8 && h < 21; };

/* ── 예약과 견적 ──
 * 손님과 가게의 1:1 방에서 각자 자기 칸에만 적는다. 손님은 요청이나 예약을, 가게는 같은 번호로 답을 적는다.
 * 가격과 시각이 양쪽에서 같을 때만 확정이므로 한쪽이 몰래 바꿀 수 없다. */
export interface Ask { order: 'ask'; shop: string; shopName: string; group: string; title: string; body: string; area: string; photo: string; start: number }
export interface Quote { order: 'quote'; price: number; start: number; lines: string; as: string; fee: string }
export interface Line { name: string; price: number; qty: number }
export interface Drop { items: Line[]; addr: string; note: string; tip: number }
export interface Book { order: 'book'; dlv?: Drop; shop: string; shopName: string; title: string; price: number; qty: number; start: number; way: Way; deal: string; group: string; kind: 'meetup'; remind: number[] }
/** out: 배달이 떠났거나 택배를 보냈다. 택배면 송장이 있다 */
export interface Answer { order: 'yes' | 'no' | 'out' | 'done'; price: number; start: number; courier?: Courier; no?: string }
export type State = 'asked' | 'quoted' | 'wait' | 'yes' | 'no' | 'out' | 'done' | 'gone' | 'past';

export function newAsk(x: Omit<Ask, 'order'>, now: number): Ask {
  if (x.start && !(x.start > now && x.start <= now + 90 * DAY)) throw kitError('invalid', '날짜는 지금부터 90일 안으로 골라 주세요.');
  return { order: 'ask', shop: x.shop, shopName: txt(x.shopName, 50), group: x.group, title: clean(x.title, 60, '무엇이 필요한지 적어 주세요.'), body: clean(x.body, 500), area: clean(x.area, 40), photo: x.photo, start: x.start };
}
export function newQuote(x: Omit<Quote, 'order'>, now: number): Quote {
  if (!int(x.price, 0, MAX_WON)) throw kitError('invalid', '금액을 숫자로 적어 주세요.');
  if (!(x.start > now && x.start <= now + 90 * DAY)) throw kitError('invalid', '날짜는 지금부터 90일 안으로 골라 주세요.');
  return { order: 'quote', price: x.price, start: x.start, lines: clean(x.lines, 300, '무엇을 해 드리는지 적어 주세요.'), as: clean(x.as, 30), fee: clean(x.fee, 30) };
}
export function newBook(x: Omit<Book, 'order' | 'kind' | 'remind' | 'price'> & { unit: number }, now: number, until = 0): Book {
  if (!int(x.qty, 1, 20)) throw kitError('invalid', '수량은 1개부터 20개까지예요.');
  if (!int(x.unit * x.qty, 0, MAX_WON)) throw kitError('invalid', '가격을 다시 확인해 주세요.');
  if (until && now >= until) throw kitError('expired', '마감한 특가예요.');
  if (!(x.start > now - 5 * MIN && x.start <= now + 90 * DAY)) throw kitError('invalid', '날짜는 지금부터 90일 안으로 골라 주세요.');
  if (until && x.way === 'pickup' && x.start > until) throw kitError('invalid', '특가가 끝나기 전 시각으로 골라 주세요.');
  const { unit, ...v } = x;
  return { ...v, order: 'book', title: txt(x.title, 60), shopName: txt(x.shopName, 50), price: unit * x.qty, kind: 'meetup', remind: [60, 10] };
}
/** 배달 주문: 담은 메뉴, 주소, 요청. 값은 메뉴 값의 합과 배달팁 */
export function newDelivery(x: { shop: string; shopName: string; items: Line[]; addr: string; note: string }, s: Shop, now: number): Book {
  if (!s.dlv || s.closed) throw kitError('invalid', '지금은 배달을 하지 않는 가게예요.');
  const items = x.items.filter((i) => i.qty !== 0); if (!items.length) throw kitError('required', '메뉴를 하나 이상 담아 주세요.');
  if (items.length > 30 || items.some((i) => !int(i.qty, 1, 20))) throw kitError('invalid', '수량은 1개부터 20개까지예요.');
  const sum = items.reduce((a, i) => a + i.price * i.qty, 0), addr = txt(x.addr, 120);
  if (sum < s.dlv.min) throw kitError('invalid', '가게가 정한 최소 주문 금액보다 적어요.');
  if (addr.length < 5) throw kitError('required', '받을 주소를 적어 주세요.');
  if (!int(sum + s.dlv.tip, 0, MAX_WON)) throw kitError('invalid', '가격을 다시 확인해 주세요.');
  return { order: 'book', shop: x.shop, shopName: txt(x.shopName, 50), title: items[0]!.name + (items.length > 1 ? ` +${items.length - 1}` : ''), price: sum + s.dlv.tip, qty: items.reduce((a, i) => a + i.qty, 0), start: now, way: 'delivery', deal: '', group: '', kind: 'meetup', remind: [], dlv: { items, addr, note: clean(x.note, 100), tip: s.dlv.tip } };
}
function readDrop(v: unknown): Drop | null {
  const d = obj(v), items = (Array.isArray(d.items) ? d.items : []).slice(0, 30).map(obj).map((i) => ({ name: txt(i.name, 40), price: i.price as number, qty: i.qty as number }));
  return items.length && items.every((i) => i.name && int(i.price, 0, MAX_WON) && int(i.qty, 1, 20)) && txt(d.addr, 120) && int(d.tip, 0, 1_000_000) ? { items, addr: txt(d.addr, 120), note: txt(d.note, 100), tip: d.tip } : null;
}
/** 가게가 배달을 보낼 때. 택배사를 고르면 송장번호도 있어야 한다 */
export function shipped(courier: string, no: string): { courier?: Courier; no?: string } {
  if (!courier) return {}; const n = cleanNo(no); if (!isCourier(courier) || !isNo(n)) throw kitError('invalid', '송장번호는 숫자 8자리부터 14자리까지예요.'); return { courier, no: n };
}
const common = (v: Raw) => typeof v.shop === 'string' && v.shop.length <= 401 && typeof v.group === 'string' && v.group.length <= 100 && txt(v.title, 60);
export function readMine(v: unknown): Ask | Book | null {
  const s = obj(v); if (!common(s)) return null;
  const base = { shop: s.shop as string, shopName: txt(s.shopName, 50), group: s.group as string, title: txt(s.title, 60) };
  if (s.order === 'ask') return { order: 'ask', ...base, body: txt(s.body, 500), area: txt(s.area, 40), photo: /^mxc:\/\/[\w.:-]+\/[\w-]+$/.test(String(s.photo)) ? s.photo as string : '', start: int(s.start, 0, 8e15) ? s.start : 0 };
  if (s.order !== 'book' || !int(s.price, 0, MAX_WON) || !int(s.qty, 1, 600) || !int(s.start, 1, 8e15)) return null;
  const dlv = s.way === 'delivery' ? readDrop(s.dlv) : null; if (s.way === 'delivery' ? !dlv : s.qty > 20) return null;
  return { order: 'book', ...base, price: s.price, qty: s.qty, start: s.start, way: dlv ? 'delivery' : s.way === 'visit' ? 'visit' : 'pickup', deal: okId(s.deal) ? s.deal : '', kind: 'meetup', remind: dlv ? [] : [60, 10], ...(dlv && { dlv }) };
}
export function readTheirs(v: unknown): Quote | Answer | null {
  const s = obj(v); if (!int(s.price, 0, MAX_WON) || !int(s.start, 0, 8e15)) return null;
  if (s.order === 'quote') return { order: 'quote', price: s.price, start: s.start, lines: txt(s.lines, 300), as: txt(s.as, 30), fee: txt(s.fee, 30) };
  return s.order === 'yes' || s.order === 'no' || s.order === 'out' || s.order === 'done' ? { order: s.order, price: s.price, start: s.start, ...(isCourier(s.courier) && isNo(s.no) && { courier: s.courier, no: s.no }) } : null;
}
export function stateOfOrder(mine: Ask | Book | null, theirs: Quote | Answer | null, now: number): State {
  if (!mine) return 'gone';
  if (theirs?.order === 'no') return 'no';
  if (mine.order === 'ask') return theirs?.order === 'quote' ? 'quoted' : 'asked';
  const same = !!theirs && theirs.price === mine.price && theirs.start === mine.start;
  if (same && (theirs.order === 'done' || theirs.order === 'out')) return theirs.order;
  if (same) return 'yes'; // 가게가 낸 견적 그대로 고르면 바로 확정
  return mine.start < now - DAY ? 'past' : 'wait';
}
/** 기다리는 예약이 내 가게에 올린 값이나 조건과 다른지. 손님이 고친 앱으로 보낼 수 있어, 맞는지 알 수 없으면 다르다고 본다. joined는 공동구매에 든 사람 수 */
export function oddBook(s: Shop | null, b: Book, joined: number): boolean {
  if (b.dlv) return !s?.dlv || b.group !== '' || b.dlv.tip !== s.dlv.tip || b.dlv.items.some((i) => s.goods.find((g) => g.name === i.name)?.price !== i.price) || b.price - b.dlv.tip < s.dlv.min || b.dlv.items.reduce((a, i) => a + i.price * i.qty, b.dlv!.tip) !== b.price;
  const d = b.deal ? s?.deals.find((x) => x.id === b.deal) : undefined, unit = b.deal ? d?.now : s?.goods.find((g) => g.name === b.title)?.price;
  return b.group !== '' || unit === undefined || unit * b.qty !== b.price || (!!d && (d.title !== b.title || joined < d.goal));
}
/** 예약 번호. 손님이 보여 주면 가게가 자기 예약 목록에서 찾는다 */
export function codeOf(id: string, customer: string): string {
  const A = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; let a = 2166136261, b = 5381, out = '';
  for (const ch of `${customer}|${id}`) { const n = ch.codePointAt(0)!; a = Math.imul(a ^ n, 16777619) >>> 0; b = (Math.imul(b, 33) + n) >>> 0; }
  for (let i = 0; i < 4; i++) out += A[(a >>> (i * 5)) & 31]; for (let i = 0; i < 4; i++) out += A[(b >>> (i * 5)) & 31];
  return out;
}
export const typedCode = (t: string) => { const c = t.toUpperCase().replace(/[^0-9A-Z]/g, ''); return c.length === 11 && c.startsWith('KKB') ? c.slice(3) : c; };
/** 값이 싼 견적부터. 같으면 빨리 올 수 있는 곳부터 */
export const compareQuotes = <T extends { q: Quote }>(list: readonly T[]) => [...list].sort((a, b) => a.q.price - b.q.price || a.q.start - b.q.start);

/* ── 이용 후기 ──
 * 가게가 이용 완료로 바꾼 주문에만 쓸 수 있다. 가게는 끝난 주문의 확인 값만 공개하고, 보는 사람은 후기의 주문 번호와 쓴 사람으로 같은 값이 나오는지 확인한다. */
export interface Review { stars: number; text: string }
export const doneKey = async (id: string, customer: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${customer}|${id}`)))].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
export const readKeys = (v: unknown) => { const k = obj(v).keys; return (Array.isArray(k) ? k : []).filter((x): x is string => typeof x === 'string' && /^[0-9a-f]{24}$/.test(x)).slice(0, 1000); };
export function newReview(stars: number, text: string): Review { if (!int(stars, 1, 5)) throw kitError('required', '별점을 골라 주세요.'); return { stars, text: clean(text, 200) }; }
export const readReview = (v: unknown): Review | null => { const r = obj(v); return int(r.stars, 1, 5) ? { stars: r.stars, text: txt(r.text, 200) } : null; };

/** 친구에게 준 예약. 가게는 원래 예약 번호로 확인한다 */
export interface ShopGift { code: string; title: string; shop: string; shopName: string; start: number; memo: string }
export function readShopGift(v: unknown): ShopGift | null {
  const g = obj(v); if (typeof g.code !== 'string' || !/^[2-9A-HJ-NP-Z]{8}$/.test(g.code) || !txt(g.title, 60) || typeof g.shop !== 'string' || !/^![^\s/#?]{1,200}:[^\s/#?]{1,200}$/.test(g.shop) || !int(g.start, 1, 8e15)) return null;
  return { code: g.code, title: txt(g.title, 60), shop: g.shop, shopName: txt(g.shopName, 50), start: g.start, memo: txt(g.memo, 100) };
}
