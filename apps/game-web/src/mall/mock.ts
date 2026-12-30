/** 미리보기용 쇼핑몰. 이 기기에만 저장하고 실제 주문은 들어가지 않는다 */
import { cartTotals, checkProduct, cleanProduct, couponOff, pickupFrom, type CartLine, type Product, type Shop } from './product.ts';
import { draftPage } from './blocks.ts';
import { needs, nextOf, shipFee } from './ship.ts';
import type { Ask, MallOrder, Review } from './api.ts';

interface Db { shops: Shop[]; products: Product[]; mine: string; coupons: string[]; orders: MallOrder[]; asks: Ask[]; reviews: (Review & { productId: string })[] }
const KEY = 'kkb-mall-mock';
const no = (message: string, code = 'BAD_REQUEST', status = 400): never => { throw Object.assign(new Error(message), { code, status }); };
let db: Db | null = null;
const ADS = [{ id: 'sample-1', title: '[예시] 아침 빵에 바르는 딸기잼', keywords: ['맛집', '빵집', '집밥'], cpc: 10, dailyLimit: 1000, state: 'active' }];
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* 사진이 많으면 이번 화면에서만 보인다 */ } };
function picture(em: string, hue: number) {
  const c = document.createElement('canvas'); c.width = c.height = 480; const g = c.getContext('2d'); if (!g) return ''; g.fillStyle = `hsl(${hue} 45% 90%)`; g.fillRect(0, 0, 480, 480); g.font = '230px "Segoe UI Emoji","Noto Color Emoji",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(em, 240, 256); return c.toDataURL('image/webp', .8);
}
function seed(now: number): Db {
  const DAY = 86_400_000, shop = (id: string, name: string, intro: string, coupons: Shop['coupons']): Shop => ({ id, name, intro, logo: '', cover: '', address: '예시 주소', phone: '', owner: '예시', bizNo: '', mailOrderNo: '', open: 600, close: 1260, offDays: [], status: 'APPROVED', coupons, notice: '' });
  const item = (id: string, shopId: string, name: string, category: string, em: string, hue: number, price: number, sale: number, more: object, points: string[], kind: Parameters<typeof draftPage>[0]) => { const photos = [picture(em, hue)].filter(Boolean); return cleanProduct({ id, shopId, name, category, price, sale, photos, stock: 20, status: 'open', prep: 60, at: now - hue * 1000, page: draftPage(kind, { name, category, photos, options: [], points }), ...more }); };
  return { mine: '', coupons: [], orders: [], asks: [], reviews: [{ id: 'r1', productId: 'm1', name: '예시 손님', stars: 5, text: '빵에 발라 먹기 좋아요.', option: '', at: now - DAY }], shops: [shop('ms1', '예시 잼가게', '과일로 만드는 작은 가게', [{ id: 'mc1', title: '첫 주문 2,000원', off: 2000, pct: 0, max: 0, min: 10000, until: now + 30 * DAY }, { id: 'mc2', title: '10% 할인', off: 0, pct: 10, max: 5000, min: 20000, until: now + 30 * DAY }]), shop('ms2', '예시 공방', '손으로 만드는 생활 소품', [])],
    products: [item('m1', 'ms1', '수제 딸기잼 300g', '식품', '🍓', 350, 12000, 9900, { categoryPath: ['식품', '가공식품', '잼'], unit: { amount: 300, unit: 'g' }, keywords: ['잼', '딸기'], stars: 5, reviews: 1, sold: 12 }, ['설탕을 줄이고 과일을 듬뿍 넣었어요', '작은 냄비에서 조금씩 끓여요'], 'food'),
      item('m2', 'ms1', '사과 주스 1L', '식품', '🍎', 10, 8000, 0, { categoryPath: ['식품', '가공식품', '음료'], unit: { amount: 1000, unit: 'ml' }, sold: 30, deal: { price: 5900, from: now - 1000, until: now + 5 * 3_600_000 } }, ['물을 섞지 않았어요'], 'food'),
      item('m3', 'ms2', '린넨 앞치마', '패션', '👗', 210, 32000, 27000, { options: [{ name: '색', values: ['베이지', '네이비'] }, { name: '크기', values: ['M', 'L'] }], variants: [{ key: '베이지 / M', add: 0, stock: 4 }, { key: '베이지 / L', add: 2000, stock: 2 }, { key: '네이비 / M', add: 0, stock: 0 }, { key: '네이비 / L', add: 2000, stock: 3 }] }, ['빨수록 부드러워지는 천이에요'], 'fashion'),
      item('m4', 'ms2', '머그컵 350ml', '주방', '☕', 40, 15000, 0, {}, ['하나씩 손으로 빚어요'], 'craft')] };
}
const load = (now: number): Db => { if (db) return db; try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Db | null; if (v?.shops) { v.products = v.products.map(cleanProduct); return (db = v); } } catch { /* 새로 만든다 */ } return (db = seed(now)); };
const NEXT: Record<string, Record<string, string>> = { placed: { accept: 'accepted', cancel: 'canceled' }, accepted: { ready: 'ready', cancel: 'canceled' }, ready: { picked: 'picked', noshow: 'noshow' } };
export const mallOrders = () => load(Date.now()).orders;
export function mallMock(method: string, path: string, body: Record<string, unknown>): unknown {
  const now = Date.now(), d = load(now), p = path.slice('/v1/mall'.length), live = new Set(d.shops.filter((s) => s.status === 'APPROVED').map((s) => s.id)), item = (id?: string) => d.products.find((x) => x.id === id) ?? no('없는 상품이에요.', 'NOT_FOUND', 404), done = <T>(v: T) => { save(); return v; };
  if (method === 'GET' && !p) return { now, shops: d.shops.filter((s) => live.has(s.id)), products: d.products.filter((x) => x.status === 'open' && live.has(x.shopId)).map((x) => ({ ...x, page: [] })), coupons: d.coupons };
  if (method === 'GET' && p === '/mine') return { shop: d.shops.find((s) => s.id === d.mine) ?? null, products: d.products.filter((x) => x.shopId === d.mine), orders: d.orders.filter((o) => o.shopId === d.mine), asks: d.asks.filter((a) => d.products.find((x) => x.id === a.productId)?.shopId === d.mine), can: ['personal', 'shipping'] };
  if (p === '/categories') return { tree: { 식품: { 가공식품: ['잼', '과자', '음료'], 신선식품: ['과일', '채소', '정육'] }, 주방: { 주방용품: ['식기', '조리도구'] } } };
  let m = /^\/items\/([\w-]+)$/.exec(p);
  if (method === 'GET' && m) { const x = item(m[1]); return { product: { ...x, categoryPath: x.categoryPath ?? [x.category] }, shop: d.shops.find((s) => s.id === x.shopId), reviews: d.reviews.filter((r) => r.productId === x.id), asks: d.asks.filter((a) => a.productId === x.id), canReview: d.orders.some((o) => ['picked', 'delivered'].includes(o.status) && o.lines.some((l) => l.itemId === x.id)) && !d.reviews.some((r) => r.productId === x.id && r.id.startsWith('my')) }; }
  if (p === '/shop') { const old = d.shops.find((s) => s.id === d.mine), s = { ...body, id: old?.id ?? 'my-shop', status: 'APPROVED' } as unknown as Shop; if (!s.name?.trim()) no('매장 이름을 적어 주세요.'); d.mine = s.id; d.shops = [...d.shops.filter((x) => x !== old), s]; return done(s); }
  if (p === '/ads/campaigns') { // 광고주 견본: 이 화면에서만 살아 있는 가짜 자료. 결제도 신청도 없다
    if (method === 'GET') return { campaigns: ADS }; const c = { id: `sample-${ADS.length + 1}`, title: String(body.title ?? '').slice(0, 40), keywords: (body.keywords as string[]).slice(0, 10), cpc: Number(body.cpc), dailyLimit: Number(body.dailyLimit), state: 'pending' }; ADS.unshift(c); return c; }
  m = /^\/ads\/campaigns\/([\w-]+)\/pause$/.exec(p); if (m) { const c = ADS.find((x) => x.id === m![1]) ?? no('없는 광고예요.'); c.state = 'paused'; return c; }
  if (p === '/ads/report') return { rows: [] };
  if (p === '/photos') return { src: body.image };
  if (p === '/items') { if (!d.mine) no('매장을 먼저 만들어 주세요.'); const x = cleanProduct({ ...body, id: body.id || `my-${crypto.randomUUID()}`, shopId: d.mine, at: body.at || now }); if (x.status === 'open') { const bad = checkProduct(x); if (bad.length) no(bad[0]!); } d.products = [x, ...d.products.filter((y) => y.id !== x.id)]; return done(x); }
  m = /^\/items\/([\w-]+)\/(remove|ask|review)$/.exec(p);
  if (m) { const x = item(m[1]), text = String(body.text ?? '').trim().slice(0, 500);
    if (m[2] === 'remove') d.products = d.products.filter((y) => y !== x); else if (!text) no('글을 적어 주세요.'); else if (m[2] === 'ask') d.asks.unshift({ id: crypto.randomUUID(), productId: x.id, name: '나', text, secret: body.secret === true, mine: true, at: now, answer: '', rich: body.rich });
    else { const n = Math.min(5, Math.max(1, Number(body.stars) || 5)); d.reviews.unshift({ id: `my-${crypto.randomUUID()}`, productId: x.id, name: '나', stars: n, text, option: '', at: now, rich: body.rich, photos: (body.photos as string[] | undefined) ?? [] }); x.stars = (x.stars * x.reviews + n) / (x.reviews + 1); x.reviews++; } return done({ ok: true }); }
  m = /^\/asks\/([\w-]+)\/answer$/.exec(p); if (m) { const a = d.asks.find((x) => x.id === m![1]); if (a) { a.answer = String(body.text ?? '').slice(0, 500); a.answerRich = body.rich; } return done({ ok: true }); }
  m = /^\/coupons\/([\w-]+)\/claim$/.exec(p); if (m) { if (!d.coupons.includes(m[1]!)) d.coupons.push(m[1]!); return done({ ok: true }); }
  if (p === '/orders') {
    const shop = d.shops.find((s) => s.id === body.shopId) ?? no('없는 매장이에요.'), t = cartTotals(body.lines as CartLine[], new Map(d.products.filter((x) => x.shopId === shop.id).map((x) => [x.id, x])), now), c = shop.coupons.find((x) => x.id === body.couponId && d.coupons.includes(x.id)), off = c ? couponOff(c, t.total, now) : 0, zip = (body.shipping as { zip: string } | undefined)?.zip, ship = zip ? shipFee(shop.shipping ?? no('배송을 받지 않는 가게예요.', 'NO_SHIPPING', 409), zip, t.total - off) : null, sum = t.total - off + (ship?.total ?? 0), at = Date.parse(String(body.pickupAt));
    if (!t.rows.length || t.rows.some((r) => !r.ok)) no('재고가 모자란 상품이 있어요.', 'SOLD_OUT', 409); if (sum !== body.expectTotal) no('값이 바뀌었어요. 다시 확인해 주세요.', 'PRICE_CHANGED', 409); if (!ship && !(at >= (pickupFrom(shop, Math.max(...t.rows.map((r) => r.p.prep)), now) ?? Infinity) - 600_000)) no('찾으러 갈 시각을 다시 골라 주세요.', 'BAD_PICKUP_TIME');
    for (const r of t.rows) { const v = r.p.variants.find((x) => x.key === r.key); if (v) v.stock -= r.qty; else r.p.stock -= r.qty; r.p.sold += r.qty; }
    const o: MallOrder = { id: crypto.randomUUID(), shopId: shop.id, storeName: shop.name, lines: t.rows.map((r) => ({ itemId: r.id, name: r.key ? `${r.p.name} (${r.key})` : r.p.name, unit: r.unit, qty: r.qty, sum: r.sum })), total: sum, off, shipping: ship, pickupAt: ship ? null : new Date(at).toISOString(), pickupCode: ship ? null : String(Math.floor(Math.random() * 10000)).padStart(4, '0'), status: 'placed', createdAt: new Date(now).toISOString(), memo: String(body.memo ?? '').slice(0, 100) };
    if (c) d.coupons = d.coupons.filter((x) => x !== c.id); d.orders.unshift(o); return done(o);
  }
  m = /^\/orders\/([\w-]+)\/(\w+)$/.exec(p);
  if (m) { const o = d.orders.find((x) => x.id === m![1]) ?? no('없는 주문이에요.'), to = (o.shipping ? nextOf('shop', o.status, m[2]!) ?? nextOf('user', o.status, m[2]!) : NEXT[o.status]?.[m[2]!]) ?? no('지금은 바꿀 수 없어요.', 'BAD_STATUS', 409); o.status = to; if (o.shipping) { const n = needs(m[2]!); if (n === 'parcel') o.shipping.parcel = body as unknown as { carrier: string; no: string }; if (n === 'reason') o.shipping.reason = String(body.reason); if (m[2] === 'receive') o.shipping.receivedAt = now; } if (to === 'canceled' || to === 'returned') for (const l of o.lines) { const x = d.products.find((y) => y.id === l.itemId), key = /\(([^()]*)\)$/.exec(l.name)?.[1], v = x?.variants.find((y) => y.key === key); if (v) v.stock += l.qty; else if (x) x.stock += l.qty; } return done(o); }
  return no('없는 주소예요.', 'NOT_FOUND', 404);
}
