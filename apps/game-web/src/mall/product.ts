/** 쇼핑몰 규칙: 상품 검사, 값 계산, 찾기, 할인권, 장바구니. 서버도 같은 규칙으로 다시 검사한다 (docs/API-MALL.md) */
import { cleanPage, type Block } from './blocks.ts';

export const CATEGORIES = ['식품', '패션', '뷰티', '생활', '주방', '가전·디지털', '가구·인테리어', '유아·아동', '스포츠·레저', '반려동물', '문구·취미', '꽃·선물', '서비스·이용권', '굿즈'] as const;
export type Category = (typeof CATEGORIES)[number];
/** 연예인 굿즈(스위치 goodsshop). 서버 MallRules와 같은 이름 */
export const GOODS: Category = '굿즈';
export const GOODS_KINDS = ['앨범', '포토카드', '응원봉', '의류·잡화', '인형', '문구', '기타'] as const;
/** ok 세 가지 확인에 동의함, used 중고, proof 판매자가 적은 정품 근거(까까바톡이 보증하지 않는다) */
export interface GoodsInfo { ok: boolean; used: boolean; proof: string }
export const UNITS = ['g', 'ml', '개', '매', 'm'] as const;
export interface Variant { key: string; add: number; stock: number }
export interface Deal { price: number; from: number; until: number }
export interface Product {
  id: string; shopId: string; name: string; category: Category; /** 대·중·소. 한 단계뿐이면 없다 */ categoryPath?: string[]; price: number; sale: number; photos: string[];
  options: { name: string; values: string[] }[]; variants: Variant[]; stock: number; keywords: string[];
  unit: { amount: number; unit: (typeof UNITS)[number] } | null; page: Block[]; facts: [string, string][];
  status: 'draft' | 'review' | 'open' | 'hidden'; prep: number; deal: Deal | null; /** 많이 사면 한 개에 덜 받기: from개부터 off원 */ bulk?: { from: number; off: number }[]; /** 장소별 재고(앞 장소부터 판다) */ places?: { name: string; qty: number }[]; /** 묶어 둔 수(팔지 않음) */ hold?: number; at: number; sold: number; stars: number; reviews: number; goods?: GoodsInfo; /** 선물할 수 있음 */ gift?: boolean; /** 신고가 모여 관리자가 확인하는 중(가게 주인에게만 옴) */ held?: boolean;
}
export interface Coupon { id: string; title: string; off: number; pct: number; max: number; min: number; until: number; /** 없으면 regular. first 첫 주문, shipping 배송비 전부, tier 이 가게에서 산 금액이 spendFrom 이상 */ kind?: 'regular' | 'first' | 'shipping' | 'tier' | 'partner' | 'again' | 'birthday' | 'member'; spendFrom?: number; /** again: 최근 90일에 물건을 받은 횟수(2~50) */ visits?: number; /** partner: 이 가게에서 받아 간 손님만 */ partner?: string }
/** 이 가게에서의 첫 주문인지, 지금까지 산 금액 */
export interface Benefits { first: boolean; spent: number }
export interface Shop { /** 꾸민 알림 글(스위치 mallrich) */ rich?: unknown; id: string; name: string; intro: string; logo: string; cover: string; address: string; phone: string; owner: string; bizNo: string; mailOrderNo: string; open: number; close: number; offDays: number[]; /** 테이블 QR 주문 테이블 수(0이면 끔) */ tables?: number; /** 테이블 QR 열쇠(가게 주인에게만 옴) */ tableKeys?: string[]; /** 제휴 가게(서로 올려야 제휴 할인권이 쓰인다) */ partners?: string[]; /** 줄서기를 받는지 */ queue?: boolean; /** 매장 톡: 상품 페이지에서 톡 문의 받기 */ talkAsk?: boolean; /** 업종 */ biz?: string; /** 가게 첫 화면 모양 */ layout?: 'grid' | 'menu' | 'gallery' | 'list'; /** 매장 스킨(mall/skins.ts의 이름) */ skin?: 'basic' | 'food' | 'cafe' | 'fashion' | 'beauty' | 'market'; /** 직원 톡 아이디 */ staff?: string[]; status: 'PENDING' | 'APPROVED' | 'REJECTED'; note?: string; coupons: Coupon[]; notice: string; /** 없으면 사업자 */ sellerType?: 'personal' | 'business'; shipping?: Ship | null }
/** 할인권 칸이 없는 가게 자료 하나 때문에 쇼핑몰 전체가 멈추지 않게 빈 칸으로 채운다 */
export const withCoupons = <S extends Shop | null>(s: S): S => s && { ...s, coupons: s.coupons ?? [] };
/** 배송비 규칙. 무료 기준이 0이면 무료 배송이 없다 */
export interface Ship { base: number; freeFrom: number; jeju: number; island: number; islandZips: string[] }

const line = (v: unknown, n: number) => typeof v === 'string' ? v.replace(/[\u0000-\u001f]+/g, ' ').replace(/ {2,}/g, ' ').trim().slice(0, n) : '';
const int = (v: unknown, a: number, b: number, or: number) => typeof v === 'number' && Number.isInteger(v) && v >= a && v <= b ? v : or;
const WON = 100_000_000;
const PHOTO = /^(uploads\/[\w.-]{1,100}|data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+)$/;
/** 상품 이름에 넣지 못하는 홍보 문구 */
const HYPE = /최저가|무료\s*배송|공짜|1위|최고|대박|파격|특가|세일|할인|사은품|이벤트|당일\s*발송|100\s*%|★|☆|♥|❤|!{2,}/;
const ILLEGAL = /담배|전자\s*담배|니코틴|주류|소주|맥주|와인|위스키|의약품|처방약|도검|총기|모의\s*총포|상품권|기프티콘\s*매입|성인용품|짝퉁|레플리카/;
const GOODS_BAN = /콘서트\s*(표|티켓)|공연\s*(표|티켓)|입장권|티켓\s*(양도|판매|팝|팔)|응모권|(팬\s*사인회|팬\s*미팅|영상\s*통화|팬싸)\s*(당첨|응모|참가|참여|입장)|당첨권|랜덤\s*(박스|상자|뽑기)|럭키\s*(박스|백)|미개봉\s*럭키|이미테이션|짭(?!짤)/;

/** 고른 값의 조합마다 재고와 추가 금액을 한 줄씩 */
export function variantKeys(options: Product['options']): string[] {
  return options.reduce<string[]>((keys, o) => keys.flatMap((k) => o.values.map((v) => k ? `${k} / ${v}` : v)), ['']).filter(Boolean);
}
/** 대분류 → 중분류 → 소분류. 서버가 준다 */
export type Tree = Record<string, Record<string, string[]>>;
/** 고른 상품들에 실제로 있는 다음 단계 이름 */
export const nextSteps = (list: readonly Product[], path: readonly string[]) => [...new Set(list.flatMap((p) => { const c = p.categoryPath; return c && c.length > path.length && path.every((x, i) => c[i] === x) ? c[path.length]! : []; }))];
const goodsOf = (v: unknown): GoodsInfo => { const g = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>; return { ok: g.ok === true, used: g.used === true, proof: line(g.proof, 200) }; };
export function cleanProduct(v: unknown): Product {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const options = (Array.isArray(o.options) ? o.options : []).slice(0, 2).flatMap((x: Record<string, unknown>) => { const name = line(x?.name, 20), values = [...new Set((Array.isArray(x?.values) ? x.values : []).map((y) => line(y, 30).replaceAll(' / ', '/')).filter(Boolean))].slice(0, 20); return name && values.length ? [{ name, values }] : []; });
  const given = new Map((Array.isArray(o.variants) ? o.variants : []).map((x: Record<string, unknown>) => [String(x?.key), x]));
  const unit = o.unit as Product['unit'], deal = o.deal as Deal | null, price = int(o.price, 0, WON, 0);
  return { id: line(o.id, 40), shopId: line(o.shopId, 40), name: line(o.name, 200), category: CATEGORIES.includes(o.category as Category) ? o.category as Category : '생활', ...(Array.isArray(o.categoryPath) && o.categoryPath.length > 1 && o.categoryPath[0] === o.category ? { categoryPath: o.categoryPath.slice(0, 3).map((x) => line(x, 20)) } : {}), ...(o.category === GOODS ? { goods: goodsOf(o.goods) } : {}), ...(o.gift === true ? { gift: true } : {}), ...(o.held === true ? { held: true } : {}), price, sale: int(o.sale, 0, WON, 0),
    photos: (Array.isArray(o.photos) ? o.photos : []).filter((x): x is string => typeof x === 'string' && PHOTO.test(x)).slice(0, 10), options,
    variants: variantKeys(options).slice(0, 100).map((key) => { const x = given.get(key); return { key, add: int(x?.add, -WON, WON, 0), stock: int(x?.stock, 0, 99_999, 0) }; }),
    stock: int(o.stock, 0, 99_999, 0), keywords: [...new Set((Array.isArray(o.keywords) ? o.keywords : []).map((x) => line(x, 20)).filter(Boolean))].slice(0, 20),
    unit: unit && typeof unit.amount === 'number' && unit.amount > 0 && unit.amount <= 1e6 && UNITS.includes(unit.unit) ? { amount: unit.amount, unit: unit.unit } : null, page: cleanPage(o.page),
    facts: (Array.isArray(o.facts) ? o.facts : []).slice(0, 15).flatMap((x): [string, string][] => Array.isArray(x) && line(x[0], 30) ? [[line(x[0], 30), line(x[1], 200)]] : []),
    status: ['draft', 'review', 'open', 'hidden'].includes(String(o.status)) ? o.status as Product['status'] : 'draft', prep: int(o.prep, 10, 10_080, 60),
    deal: deal && int(deal.price, 100, WON, 0) && deal.until > deal.from ? { price: deal.price, from: deal.from, until: deal.until } : null, places: (Array.isArray(o.places) ? o.places : []).slice(0, 5).filter((x: { name: string; qty: number }) => typeof x?.name === 'string' && x.name.trim() && int(x?.qty, 0, 99_999, -1) >= 0).map((x: { name: string; qty: number }) => ({ name: x.name.trim().slice(0, 20), qty: x.qty })), hold: int(o.hold, 0, 99_999, 0), bulk: (Array.isArray(o.bulk) ? o.bulk : []).slice(0, 3).filter((b: { from: number; off: number }) => int(b?.from, 2, 99, 0) && int(b?.off, 10, WON, 0)).map((b: { from: number; off: number }) => ({ from: b.from, off: b.off })), at: int(o.at, 0, 1e14, 0), sold: int(o.sold, 0, 1e9, 0), stars: typeof o.stars === 'number' ? Math.min(5, Math.max(0, o.stars)) : 0, reviews: int(o.reviews, 0, 1e9, 0) };
}
/** 상품 정보 칸: '이름: 내용' 줄만 표에 넣는다. 나머지는 버리지 않고 돌려준다 (상세 페이지의 글이 된다) */
export function splitFacts(v: string): { facts: [string, string][]; rest: string } {
  const facts: [string, string][] = [], rest: string[] = [];
  for (const l of v.split('\n')) { const m = /^\s*([^:：]{1,30}?)\s*[:：]\s*(.{0,200})$/.exec(l); if (m && facts.length < 15 && !/^https?$/i.test(m[1]!) && !(/\d$/.test(m[1]!) && /^\d/.test(m[2]!))) facts.push([m[1]!, m[2]!.trim()]); else if (l.trim()) rest.push(l.trim()); }
  return { facts, rest: rest.join('\n') };
}
/** 올리기 전에 고칠 곳. 비어 있으면 올려도 된다 */
export function checkProduct(p: Product): string[] {
  const out: string[] = [], text = [p.name, ...p.keywords, ...p.page.flatMap((b) => Object.values(b)).flat(2).filter((x) => typeof x === 'string' && !x.startsWith('data:'))].join(' ');
  if ([...p.name].length < 2 || [...p.name].length > 120) out.push('상품 이름은 2자부터 120자까지예요.');
  if (HYPE.test(p.name)) out.push('상품 이름에는 홍보 문구(최저가, 할인, 무료배송 등)를 넣을 수 없어요.');
  if (ILLEGAL.test(text)) out.push('팔 수 없는 물건(술, 담배, 의약품, 상품권 등)이 들어 있어요.');
  if (p.category === GOODS) {
    if (GOODS_BAN.test(`${text} ${p.facts.flat().join(' ')} ${p.goods?.proof ?? ''}`)) out.push('굿즈 샵에서는 공연 표, 응모권, 당첨권, 랜덤 박스, 가짜를 팔 수 없어요.');
    if ((p.categoryPath ?? []).length < 2) out.push('굿즈 종류(앨범, 포토카드 등)를 골라 주세요.');
    if (!p.goods?.ok) out.push('굿즈는 확인 항목에 동의해야 팔 수 있어요.');
  }
  if (!p.photos.length) out.push('대표 사진을 한 장 이상 올려 주세요.');
  if (p.price < 100 || p.price % 10) out.push('가격은 100원부터, 10원 단위로 적어 주세요.');
  if (p.sale && p.sale >= p.price) out.push('할인가는 정상가보다 낮아야 해요.');
  if (p.deal && p.deal.price >= (p.sale || p.price)) out.push('타임딜 가격은 지금 파는 값보다 낮아야 해요.');
  if (p.deal && p.deal.until - p.deal.from > 7 * 86_400_000) out.push('타임딜은 7일까지예요.');
  if (p.variants.some((v) => (p.sale || p.price) + v.add < 100)) out.push('옵션을 더한 값이 100원보다 적은 조합이 있어요.');
  if (variantKeys(p.options).length > 100) out.push('옵션 조합은 100개까지예요.');
  if (stockOf(p) < 1) out.push('재고를 1개 이상 적어 주세요.');
  if (!p.page.length) out.push('상세 설명을 만들어 주세요. 틀을 고르면 바로 채워져요.');
  return out;
}
export const stockOf = (p: Product, key = '') => p.variants.length ? key ? p.variants.find((v) => v.key === key)?.stock ?? 0 : p.variants.reduce((n, v) => n + v.stock, 0) : Math.max(0, p.stock - (p.hold ?? 0));
export const dealOn = (p: Product, now: number) => !!p.deal && p.deal.from <= now && now < p.deal.until;
export const priceOf = (p: Product, now: number, key = '', qty = 1) => Math.max(0, (dealOn(p, now) ? p.deal!.price : p.sale || p.price) - ([...(p.bulk ?? [])].reverse().find((b) => qty >= b.from)?.off ?? 0) + (p.variants.find((v) => v.key === key)?.add ?? 0));
export const percentOff = (p: Product, now: number) => { const v = priceOf(p, now); return v < p.price ? Math.floor((p.price - v) * 100 / p.price) : 0; };
/** 단위 가격: g·ml은 100마다, 나머지는 하나마다 */
export function unitPrice(p: Product, now: number): string { if (!p.unit) return ''; const per = p.unit.unit === 'g' || p.unit.unit === 'ml' ? 100 : 1; return `${per === 1 ? '1' : per}${p.unit.unit}당 ${Math.round(priceOf(p, now) / p.unit.amount * per).toLocaleString('ko-KR')}원`; }

/** 가장 빨리 찾아갈 수 있는 시각. 문 닫은 시간과 쉬는 날을 건너뛴다 (한국 시각) */
export function pickupFrom(s: Pick<Shop, 'open' | 'close' | 'offDays'>, prep: number, now: number): number | null {
  const H9 = 9 * 3_600_000, DAY = 86_400_000, MIN = 60_000; let left = Math.max(30, prep) * MIN;
  for (let i = 0; i < 15; i++) {
    const day = Math.floor((now + H9) / DAY) * DAY - H9 + i * DAY; if (s.offDays.includes(new Date(day + H9).getUTCDay()) || s.close <= s.open) continue;
    const start = Math.max(now, day + s.open * MIN), end = day + s.close * MIN; if (start >= end) continue;
    if (start + left <= end) return Math.ceil((start + left) / (10 * MIN)) * 10 * MIN; left -= end - start;
  }
  return null;
}

/* ── 찾기 ── */
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
export const chosung = (s: string) => [...s].map((c) => { const n = c.charCodeAt(0) - 0xac00; return n >= 0 && n < 11172 ? CHO[Math.floor(n / 588)]! : c; }).join('');
const flat = (s: string) => s.toLocaleLowerCase('ko').replace(/\s+/g, '');
export function matches(p: Product, q: string, shop = '') {
  const words = q.trim().split(/\s+/).filter(Boolean), all = flat([p.name, p.category, shop, ...p.keywords].join('|')), cho = chosung(all);
  return words.every((w) => { const x = flat(w); return all.includes(x) || (/^[ㄱ-ㅎ]+$/.test(x) && cho.includes(x)); });
}
/** 지금 살 수 있는 옵션 값 */
export const inStock = (p: Product) => [...new Set(p.variants.filter((v) => v.stock > 0).flatMap((v) => v.key.split(' / ')))];
export interface Query { q: string; category: string; /** 중분류와 소분류 */ sub?: string[]; min: number; max: number; stock: boolean; off: boolean; /** 별점이 이보다 높은 것만 */ stars?: number; /** 재고가 있는 옵션 값 */ option?: string; sort: 'new' | 'low' | 'high' | 'sold' | 'stars' }
export function findProducts(list: readonly Product[], q: Query, shops: ReadonlyMap<string, Pick<Shop, 'name'>>, now: number): Product[] {
  const by: Record<Query['sort'], (a: Product, b: Product) => number> = { new: (a, b) => b.at - a.at, low: (a, b) => priceOf(a, now) - priceOf(b, now), high: (a, b) => priceOf(b, now) - priceOf(a, now), sold: (a, b) => b.sold - a.sold, stars: (a, b) => b.stars - a.stars || b.reviews - a.reviews };
  return list.filter((p) => { const v = priceOf(p, now); return p.status === 'open' && (!q.category || p.category === q.category) && (q.sub ?? []).every((x, i) => p.categoryPath?.[i + 1] === x) && v >= q.min && (!q.max || v <= q.max) && (!q.stock || stockOf(p) > 0) && (!q.off || percentOff(p, now) > 0) && p.stars >= (q.stars ?? 0) && (!q.option || inStock(p).includes(q.option)) && matches(p, q.q, shops.get(p.shopId)?.name); }).sort(by[q.sort]);
}

/* ── 장바구니 ── */
export interface CartLine { id: string; key: string; qty: number }
export const MAX_QTY = 99;
export function putLine(cart: readonly CartLine[], l: CartLine, set = false): CartLine[] {
  const old = cart.find((x) => x.id === l.id && x.key === l.key), qty = Math.min(MAX_QTY, (set ? 0 : old?.qty ?? 0) + l.qty);
  const rest = cart.filter((x) => x !== old); return qty < 1 ? rest : old ? cart.map((x) => x === old ? { ...l, qty } : x) : [...rest, { ...l, qty }].slice(-50);
}
/** 이 상품을 장바구니에 몇 개 더 담을 수 있는지. 이미 담은 것까지 합쳐 남은 수량을 넘지 않는다 */
export function roomFor(cart: readonly CartLine[], p: Product, key = ''): { had: number; room: number } {
  const had = cart.find((x) => x.id === p.id && x.key === key)?.qty ?? 0; return { had, room: Math.max(0, Math.min(MAX_QTY, stockOf(p, key)) - had) };
}
export const couponOff = (c: Coupon, total: number, now: number) => now < c.until && total >= c.min ? Math.min(total, c.pct ? Math.min(Math.floor(total * c.pct / 100 / 10) * 10, c.max || Infinity) : c.off) : 0;
/** 할인권 종류까지 따져 깎이는 돈. fee는 이 할인권을 썼을 때의 배송비. 첫 주문과 산 금액을 모르면(ben 없음) 쓰지 않는다 */
export function couponCut(c: Coupon, total: number, now: number, fee = 0, ben?: Benefits): number {
  if (c.kind === 'shipping') return now < c.until && total >= c.min ? fee : 0;
  if ((c.kind === 'first' && !ben?.first) || (c.kind === 'tier' && !(ben && ben.spent >= (c.spendFrom ?? Infinity)))) return 0;
  return couponOff(c, total, now);
}
/** 받아 둔 할인권 가운데 가장 많이 깎이는 한 장 */
export const bestCoupon = (list: readonly Coupon[], total: number, now: number, fee = 0, ben?: Benefits) => list.map((c) => ({ c, off: couponCut(c, total, now, fee, ben) })).filter((x) => x.off > 0).sort((a, b) => b.off - a.off || a.c.until - b.c.until)[0] ?? null;
export function cartTotals(lines: readonly CartLine[], products: ReadonlyMap<string, Product>, now: number) {
  const rows = lines.flatMap((l) => { const p = products.get(l.id); if (!p) return []; const unit = priceOf(p, now, l.key, l.qty), stock = p.status === 'open' ? stockOf(p, l.key) : 0, gone = p.variants.length > 0 && !p.variants.some((v) => v.key === l.key); return [{ ...l, p, unit, stock: gone ? 0 : stock, sum: unit * l.qty, ok: !gone && stock >= l.qty }]; });
  const list = rows.reduce((n, r) => n + (r.p.price + (r.unit - priceOf(r.p, now, '', r.qty))) * r.qty, 0), total = rows.reduce((n, r) => n + r.sum, 0);
  return { rows, list, total, saved: list - total };
}
export { bizNoOk } from '../talk/app/biz-no.ts';
