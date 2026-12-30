/** 쇼핑몰: 상품 목록, 상품 상세, 장바구니. 돈은 매장에서 낸다 */
import '../lay.css';
import { TALK } from '../talk/flag.ts';
import { blank } from '../ui/blank.ts';
import '../mall.css';
import { findAddress } from '../ui/address.ts';
import { api, ApiFailure } from '../api/index.ts';
import { fmtNum, fmtWon, h, raw, set, toast, tr, locale } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView, showError } from './common.ts';
import { kstInput, pickupText } from './orders.ts';
import { richField, said } from '../mall/rich-field.ts';
import { seen as told } from '../stats/seen.ts';
import { addFound, clearFound, found, liked, mall, readCart, saveCart, sawItem, seen, toggleLike, type Detail, type Front, type Review, type Showcase } from '../mall/api.ts';
import { bestCoupon, cartTotals, CATEGORIES, type Category, couponCut, dealOn, findProducts, inStock, matches, MAX_QTY, nextSteps, percentOff, pickupFrom, priceOf, putLine, roomFor, stockOf, unitPrice, type Benefits, type CartLine, type Product, type Query, type Shop } from '../mall/product.ts';
import { isZip, shipFee } from '../mall/ship.ts';
import { btn } from '../mall/ui.ts';
import { lucide } from '../ui/lucide.ts';
import { iconBtn } from '../talk/menu-ui.ts';
import { reviewRule } from '../ui/review-rule.ts';
import { openPics } from '../ui/photo-show.ts';
import { featureOn } from '../ui/features.ts';
import { queueBox } from '../mall/queue-ui.ts';
import { skinClass, skinOf } from '../mall/skins.ts';
import { icBag, icHeart } from '../ui/icons.ts';
import { emoji3d } from '../ui/emoji3d.ts';
import { goodsNote } from '../mall/goods-ui.ts';
import { canGift } from '../mall/gift.ts';

const PICS: Record<Category, string> = { '식품': '🥗', '패션': '👕', '뷰티': '💄', '생활': '🧺', '주방': '🍳', '가전·디지털': '💻', '가구·인테리어': '🛋️', '유아·아동': '🧸', '스포츠·레저': '⚽', '반려동물': '🐶', '문구·취미': '🎨', '꽃·선물': '🎁', '서비스·이용권': '🎟️', '굿즈': '💿' };
const PLACE = 'kkb-place'; // 받을 곳: 이 기기에만 둔다
const placeOf = (): { zip: string; addr: string } | null => { try { const v = JSON.parse(localStorage.getItem(PLACE) ?? 'null') as { zip?: unknown; addr?: unknown } | null; return v && isZip(String(v.zip ?? '')) && typeof v.addr === 'string' ? { zip: String(v.zip), addr: v.addr.slice(0, 100) } : null; } catch { return null; } };
function placeLine() {
  const b = h('button', { type: 'button', class: 'ml-place' }), draw = () => { const p = placeOf(); set(b, h('span', {}, '배송지'), h('b', {}, p ? raw(p.addr) : '받을 곳을 정해 주세요'), h('i', { class: 'go', 'aria-hidden': 'true' })); }; draw();
  const keep = (zip: string, addr: string) => { try { localStorage.setItem(PLACE, JSON.stringify({ zip, addr })); } catch { /* 이번만 */ } draw(); };
  b.onclick = () => { const zip = h('input', { class: 'inp', inputmode: 'numeric', maxlength: 5, value: placeOf()?.zip ?? '', autocomplete: 'postal-code' }), m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '배송지'), h('p', { class: 'muted' }, '주소를 고르면 장바구니에 우편번호가 미리 채워져요. 이 기기에만 저장돼요.'), findAddress((a) => { keep(a.zip, a.road); m.close(); }), h('label', { class: 'field' }, '우편번호', zip), btn('저장', 'btn--block', () => { if (!isZip(zip.value)) throw new Error('우편번호 다섯 자리를 적어 주세요.'); keep(zip.value, zip.value); m.close(); })), { label: '배송지' }); };
  return b;
}

/** 후기 지우기(쓴 사람)·숨기기(관리자). 관리자인지는 숨긴 후기 목록을 열 수 있는지로 한 번만 본다 */
let admin: Promise<boolean> | null = null;
function reviewTools(item: string, r: Review): HTMLElement {
  const box = h('div', { class: 'ml-rv-tools' }), go = (path: string, ask: string, done: string) => h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: async () => {
    if (!confirm(tr(ask))) return; const reason = r.mine ? '' : (prompt(tr('숨기는 까닭을 적어 주세요. 관리 기록에 남아요.')) ?? '').trim(); if (!r.mine && !reason) return;
    try { await api.raw('POST', path, r.mine ? {} : { reason }); toast(done); box.closest('li')?.remove(); } catch (e) { toast((e as Error).message, 'err'); } } }, tr(r.mine ? '지우기' : '숨기기'));
  if (r.mine) box.append(go(`/v1/mall/items/${item}/reviews/${r.id}/remove`, '이 후기를 지울까요? 되돌릴 수 없어요.', '후기를 지웠어요.'));
  else void (admin ??= api.raw('GET', '/v1/mall/review/reviews').then(() => true, () => false)).then((ok) => { if (ok) box.append(go(`/v1/mall/review/reviews/${item}/${r.id}/hide`, '이 후기를 손님들에게서 숨길까요? 관리자 화면에서 다시 보이게 할 수 있어요.', '후기를 숨겼어요.')); });
  return box;
}
/** 테이블 QR로 들어온 손님: 그 가게 장바구니에서 '테이블에서 먹기'를 고를 수 있다(결제는 매장에서) */
const TABLE = 'kkb-table';
const seatOf = (shop: string): { table: string; key: string } => { try { const v = JSON.parse(sessionStorage.getItem(TABLE) ?? 'null') as { shop?: string; table?: string; key?: string } | null; return v?.shop === shop && /^[0-9]{1,3}$/.test(v.table ?? '') ? { table: v.table!, key: v.key ?? '' } : { table: '', key: '' }; } catch { return { table: '', key: '' }; } };
const tableOf = (shop: string): string => seatOf(shop).table;
import { pageView, photoSrc } from '../mall/view.ts';
import { hop, arrive, celebrate, slideBtn, undo, roll, swipeAway } from '../ui/alive.ts';

const empty = (title: string, text: string, ...more: HTMLElement[]) => blank(icBag, title, text, ...more);
const off = () => empty('업데이트 중이에요', '조금 뒤에 다시 이용해 주세요.', h('a', { class: 'btn', href: '#/stores' }, '동네 매장 보기'));
const isOff = (e: unknown) => e instanceof ApiFailure && (e.status === 404 || e.status === 403);
const stars = (n: number) => h('span', { class: 'ml-star', role: 'img', 'aria-label': tr(`별점 ${n.toFixed(1)}`) }, raw(`★ ${n.toFixed(1)}`));
function price(p: Product, now: number, key = '') {
  const pct = percentOff(p, now), v = priceOf(p, now, key), unit = key ? '' : unitPrice(p, now);
  return h('div', { class: 'ml-price' }, pct ? h('s', { class: 'num' }, fmtWon(p.price)) : null, h('b', { class: 'num' }, pct ? h('em', {}, raw(`${pct}%`)) : null, fmtWon(v)), unit ? h('small', {}, unit) : null, ...(p.bulk ?? []).map((b) => h('small', { class: 'ml-bulk' }, tr('{0}개부터 한 개에 {1} 덜').replace('{0}', String(b.from)).replace('{1}', fmtWon(b.off)))));
}
const fullText = (had: number, room: number) => tr(room ? `장바구니에 이미 ${had}개 있어서 ${room}개만 더 담을 수 있어요.` : `장바구니에 이미 ${had}개 있어서 더 담을 수 없어요.`);
/** 담기 단추: 옵션이 없으면 바로 담고, 있으면 상품 화면에서 고르게 한다 */
const putBtn = (p: Product) => { const b = h('button', { type: 'button', class: 'ml-put', 'aria-label': tr('{0} 담기').replace('{0}', () => p.name) }, icBag()); b.onclick = () => { if (p.variants.length > 1) { location.hash = `#/mall/i/${encodeURIComponent(p.id)}`; return; } const key = p.variants[0]?.key ?? '', { had, room } = roomFor(readCart(), p, key); if (!room) { toast(fullText(had, room), 'err'); return; } saveCart(putLine(readCart(), { id: p.id, key, qty: 1 })); hop(b); toast('장바구니에 담았어요.'); const n = document.querySelector('.ml-top [href="#/mall/cart"]'); if (n) n.textContent = tr(`담은 것 ${readCart().length}`); }; return b; };
/** rank: 랭킹 화면에서만 순위를 붙인다 */
export function card(p: Product, shop: string, now: number, rank = 0) {
  const like = h('button', { type: 'button', class: 'ml-like', 'aria-pressed': String(liked().includes(p.id)), 'aria-label': `${p.name} 찜` }, icHeart()); like.onclick = () => like.setAttribute('aria-pressed', String(toggleLike(p.id)));
  return h('li', {}, h('a', { href: `#/mall/i/${encodeURIComponent(p.id)}` }, h('span', { class: 'ml-pic' }, p.photos[0] ? h('img', { src: photoSrc(p.photos[0]), alt: '', loading: 'lazy' }) : null, rank ? h('i', { class: 'ml-rank num' }, String(rank)) : dealOn(p, now) ? h('i', {}, '타임딜') : p.bulk?.length ? h('i', {}, '묶음할인') : p.goods?.used ? h('i', {}, '중고') : null, stockOf(p) < 1 ? h('i', { class: 'is-out' }, '품절') : null),
    h('span', { class: 'ml-name' }, raw(p.name)), price(p, now), h('small', {}, raw(shop), p.reviews ? h('span', {}, ' · ', stars(p.stars), raw(` (${p.reviews})`)) : null)), like, stockOf(p) > 0 ? h('span', { class: 'ml-over' }, putBtn(p)) : null);
}

/** 목록에서 보던 자리. 방문 기록(history.state)에 적어 두어, 뒤로 오면 그대로이고 메뉴로 새로 들어오면 처음부터다 */
interface Spot { q: Query; only: string; view: 'home' | 'rank' | 'first' | 'sale' | 'event'; y: number }
const scroller = () => document.querySelector<HTMLElement>('main.main');
const spotNow = () => (history.state as { mall?: Spot } | null)?.mall;
export function mallPage(): Page {
  const el = h('div', { class: 'ml' }), page: Page = { el, title: '쇼핑몰' }, asked = new URLSearchParams(location.hash.split('?')[1] ?? '');
  const q: Query = { q: (asked.get('q') ?? '').slice(0, 40), category: '', min: 0, max: 0, stock: false, off: false, sort: 'new' }; const shopId = asked.get('shop') ?? ''; let only = '', timer = 0, view: Spot['view'] = 'home', ready = false, gone = false; const back = spotNow(); if (back) { Object.assign(q, back.q); only = back.only; view = back.view; }
  const atTable = asked.get('table') ?? ''; if (shopId && /^[0-9]{1,3}$/.test(atTable)) sessionStorage.setItem(TABLE, JSON.stringify({ shop: shopId, table: atTable, key: (asked.get('k') ?? '').slice(0, 24) }));
  async function load() {
    set(el, loading(4)); let f: Front, show: Showcase; try { const s = mall.showcase().catch((): Showcase => ({ banners: [], events: [] })); f = await mall.front(); show = await s; } catch (e) { set(el, isOff(e) ? off() : retryView(() => void load())); return; }
    const shops = new Map(f.shops.map((s) => [s.id, s])), skew = f.now - Date.now(), now = () => Date.now() + skew, shop = shops.get(shopId), all = f.products.filter((p) => !shopId || p.shopId === shopId);
    const search = h('input', { class: 'inp', type: 'search', value: q.q, placeholder: '상품 찾기 (초성도 돼요: ㄸㄱㅈ)', 'aria-label': '상품 찾기' }), list = h('ul', { class: `ml-grid${shop?.layout && shop.layout !== 'grid' && featureOn('shoplayout') ? ` ml-lay-${shop.layout}` : ''}` }), count = h('p', { class: 'muted', role: 'status' });
    if (shop) told('shop', shop.id, 'view');
    el.className = `ml${shop && featureOn('shoplayout') ? skinClass(skinOf(shop)) : ''}`; // 매장 스킨
    const grid = (items: Product[], cls = '') => h('ul', { class: `ml-grid ${cls}` }, ...items.map((p) => card(p, shops.get(p.shopId)?.name ?? '', now())));
    const firsts = f.shops.filter((s) => s.coupons.some((c) => c.kind === 'first' && c.until > now())), pool = () => view === 'first' ? all.filter((p) => firsts.some((s) => s.id === p.shopId)) : view === 'event' ? all.filter((p) => show.events.some((e) => e.itemIds.includes(p.id))) : view === 'rank' ? all.filter((p) => p.sold > 0) : all;
    const draw = () => { const rows = findProducts(only === 'like' ? all.filter((p) => liked().includes(p.id)) : pool(), q, shops, now()); count.textContent = tr(`상품 ${rows.length}개`); set(list, ...rows.slice(0, 200).map((p, i) => card(p, shops.get(p.shopId)?.name ?? '', now(), view === 'rank' && !q.q && q.sort === 'sold' ? i + 1 : 0))); if (!rows.length) list.append(h('li', { class: 'ml-none' }, only ? '찜한 상품이 없어요.' : view === 'first' && !q.q ? '지금은 첫 주문 할인권을 주는 가게가 없어요.' : view === 'event' && !q.q ? '지금 열린 기획전이 없어요.' : view === 'sale' && !q.q ? '지금 할인하는 상품이 없어요.' : !all.length ? '아직 파는 상품이 없어요. 가게가 문을 열면 여기에 나와요.' : '맞는 상품이 없어요. 찾는 말이나 조건을 바꿔 보세요.')); };
    const hints = h('div', { class: 'ml-hints', hidden: true }), use = (v: string) => { search.value = q.q = v; addFound(v); hints.hidden = true; special.hidden = true; draw(); };
    /* 글자가 없으면 최근 찾은 말, 있으면 맞는 상품 이름 */
    const drawHints = () => {
      const t = search.value.trim(), list = t ? [...new Set(all.filter((p) => matches(p, t)).map((p) => p.name))].filter((x) => x !== t).slice(0, 6) : found();
      hints.hidden = !list.length || document.activeElement !== search; set(hints, ...list.map((x) => h('button', { type: 'button', onmousedown: (e: Event) => e.preventDefault(), onclick: () => use(x) }, raw(x))), !t && list.length ? h('button', { type: 'button', class: 'ml-hints__x', onmousedown: (e: Event) => e.preventDefault(), onclick: () => { clearFound(); drawHints(); } }, '최근 찾은 말 지우기') : null);
    };
    search.onfocus = drawHints; search.onblur = () => { hints.hidden = true; }; search.onchange = () => addFound(search.value); search.onkeydown = (e) => { if (e.key === 'Escape') hints.hidden = true; };
    search.oninput = () => { q.q = search.value.slice(0, 40); special.hidden = !!q.q || view !== 'home'; draw(); drawHints(); };
    const subs = () => q.category ? [0, 1].flatMap((i) => { const at = (q.sub ?? []).slice(0, i), list = at.length === i ? nextSteps(all, [q.category, ...at]) : []; return list.length ? [h('div', { class: 'ml-chips ml-sub', role: 'group', 'aria-label': i ? '소분류' : '중분류' }, ...list.map((c) => { const on = q.sub?.[i] === c; return h('button', { type: 'button', 'aria-pressed': String(on), onclick: () => { q.sub = on ? at : [...at, c]; drawChips(); draw(); } }, c); }))] : []; }) : [];
    const chips = h('div', {}), drawChips = () => set(chips, h('div', { class: 'ml-chips', role: 'group', 'aria-label': '분류' }, ...['', 'like', ...CATEGORIES.filter((c) => all.some((p) => p.category === c))].map((c) => h('button', { type: 'button', 'aria-pressed': String(c === 'like' ? only === 'like' : !only && q.category === c), onclick: () => { only = c === 'like' ? c : ''; q.category = c === 'like' ? '' : c; q.sub = []; drawChips(); draw(); } }, c === 'like' ? '♥ 찜' : c || '전체'))), ...subs());
    const sort = h('select', { class: 'inp', 'aria-label': '순서' }, ...([['new', '새로 나온 순'], ['sold', '많이 팔린 순'], ['stars', '별점 높은 순'], ['low', '낮은 가격순'], ['high', '높은 가격순']] as const).map(([v, t]) => h('option', { value: v }, t))); sort.value = q.sort; sort.onchange = () => { q.sort = sort.value as Query['sort']; draw(); };
    const filter = btn('거르기', 'btn--ghost btn--sm', () => { const num = (label: string, v: number) => h('input', { class: 'inp', type: 'number', min: 0, step: 1000, inputmode: 'numeric', 'aria-label': label, placeholder: label, value: v || '' }), min = num('가장 낮은 값', q.min), max = num('가장 높은 값', q.max), stock = h('input', { type: 'checkbox', checked: q.stock }), sale = h('input', { type: 'checkbox', checked: q.off }), star = h('select', { class: 'inp', 'aria-label': '별점' }, ...[0, 3, 4, 4.5].map((n) => h('option', { value: n }, n ? `별점 ${n} 이상` : '모든 별점'))), opts = [...new Set(all.filter((p) => !q.category || p.category === q.category).flatMap(inStock))].sort((a, b) => a.localeCompare(b, 'ko')).slice(0, 200), option = h('select', { class: 'inp', 'aria-label': '옵션' }, h('option', { value: '' }, '모든 옵션'), ...opts.map((o) => h('option', { value: o }, raw(o)))); star.value = String(q.stars ?? 0); option.value = opts.includes(q.option ?? '') ? q.option! : '';
      const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '거르기'), h('div', { class: 'ml-two' }, min, max), h('div', { class: 'ml-two' }, star, opts.length ? option : null), h('label', { class: 'ml-check' }, stock, '살 수 있는 것만'), h('label', { class: 'ml-check' }, sale, '할인하는 것만'), btn('보기', 'btn--block', () => { q.min = Number(min.value) || 0; q.max = Number(max.value) || 0; q.stock = stock.checked; q.off = sale.checked; q.stars = Number(star.value); q.option = option.value; m.close(); draw(); })), { label: '거르기' }); });
    const deals = all.filter((p) => dealOn(p, now()) && stockOf(p) > 0).sort((a, b) => a.deal!.until - b.deal!.until), recent = seen().flatMap((id) => all.find((p) => p.id === id) ?? []).slice(0, 10), left = h('b', { class: 'num' }), byId = new Map(all.map((p) => [p.id, p])), best = all.filter((p) => p.sold > 0 && stockOf(p) > 0).sort((a, b) => b.sold - a.sold).slice(0, 10);
    const set1 = show.banners.filter((b) => byId.has(b.itemId)), banners = shop ? [] : set1.length ? set1 : best.filter((p) => p.photos[0]).slice(0, 3).map((p) => ({ itemId: p.id, image: p.photos[0]!, title: p.name })), // 관리자 추천이 없으면 많이 팔린 상품을 크게
    events = shop ? [] : show.events.map((e) => ({ title: e.title, items: e.itemIds.flatMap((id) => byId.get(id) ?? []) })).filter((e) => e.items.length);
    /** 이 가게와 서로 제휴한 가게가 이 가게 손님에게 주는 할인권 */
    const friends = shop && featureOn('partnercoupon') ? f.shops.filter((o) => o.id !== shop.id && (shop.partners ?? []).includes(o.id) && (o.partners ?? []).includes(shop.id) && o.coupons.some((c) => c.kind === 'partner' && c.partner === shop.id)) : [];
    const catsAt = h('div', {}), mineAt = h('div', {}); if (TALK && !shop) void import('../talk/pick-goods.ts').then((x) => x.pickGoods(mineAt, all.filter((p) => stockOf(p) > 0), (items) => grid(items, 'is-row'))).catch(() => {}); const special = h('div', { hidden: !!q.q || view !== 'home' }, shop ? shopHead(shop, f.coupons) : null, shop && shop.queue && featureOn('mallqueue') ? queueBox(shop.id) : null, ...friends.map((o) => h('section', {}, h('h2', {}, h('a', { href: `#/mall?shop=${encodeURIComponent(o.id)}` }, raw(o.name)), ' ', tr('제휴 할인권')), couponList({ ...o, coupons: o.coupons.filter((c) => c.kind === 'partner' && c.partner === shop!.id) }, f.coupons))), catsAt, banners.length ? reel(banners.map((b) => h('a', { href: `#/mall/i/${encodeURIComponent(b.itemId)}` }, h('img', { src: photoSrc(b.image), alt: '' }), h('b', {}, raw(b.title)))), 'ml-banners', '추천') : null, mineAt, deals.length ? h('section', {}, h('div', { class: 'ml-h' }, h('h2', {}, '타임딜'), left), grid(deals.slice(0, 10), 'is-row')) : null, ...events.map((e) => h('section', {}, h('div', { class: 'ml-h' }, h('h2', {}, raw(e.title))), grid(e.items, 'is-row'))), best.length > 2 ? h('section', {}, h('div', { class: 'ml-h' }, h('h2', {}, '많이 찾는 상품')), h('ul', { class: 'ml-grid is-row' }, ...best.map((p, i) => card(p, shops.get(p.shopId)?.name ?? '', now(), i + 1)))) : null, recent.length && !shop ? h('section', {}, h('div', { class: 'ml-h' }, h('h2', {}, '최근 본 상품')), grid(recent, 'is-row')) : null);
    const tick = () => { if (!deals.length) return; const s = Math.max(0, Math.floor((deals[0]!.deal!.until - now()) / 1000)), t = (n: number) => String(n).padStart(2, '0'); left.textContent = tr(`${Math.floor(s / 3600)}:${t(Math.floor(s / 60) % 60)}:${t(s % 60)} 남음`); };
    const tabs = shop ? null : h('nav', { class: 'ml-tabs', 'aria-label': '쇼핑몰 메뉴' }, ...([['home', '홈'], ['rank', '랭킹'], ['first', '첫구매 혜택'], ['sale', '세일'], ['event', '기획전']] as const).map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(view === v), onclick: (e: Event) => {
      view = v; q.off = v === 'sale'; q.sort = v === 'rank' ? 'sold' : 'new'; sort.value = q.sort; only = ''; for (const x of tabs!.children) x.setAttribute('aria-pressed', String(x === e.currentTarget)); special.hidden = v !== 'home' || !!q.q; drawPerk(); drawChips(); draw();
    } }, t))), perk = h('div', {}), drawPerk = () => set(perk, ...(view === 'first' ? firsts.map((s) => h('section', {}, h('h2', {}, h('a', { href: `#/mall?shop=${encodeURIComponent(s.id)}` }, raw(s.name))), couponList({ ...s, coupons: s.coupons.filter((c) => c.kind === 'first') }, f.coupons))) : []));
    const cats = shop ? null : h('div', { class: 'ml-cats', role: 'group', 'aria-label': '분류 바로 가기' }, ...CATEGORIES.filter((c) => all.some((p) => p.category === c)).map((c) => h('button', { type: 'button', onclick: () => { only = ''; q.category = c; q.sub = []; drawChips(); draw(); chips.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } }, h('i', {}, emoji3d(PICS[c], 40)), h('span', {}, c))));
    if (cats && cats.children.length > 2) set(catsAt, cats);
    clearInterval(timer); timer = window.setInterval(tick, 1000); tick(); drawPerk(); drawChips(); draw();
    set(el, api.mode === 'mock' ? h('p', { class: 'notice' }, '미리보기예요. 예시 상품이고 실제로 주문되지 않아요.') : null, h('div', { class: 'ml-top' }, search, h('a', { class: 'btn btn--ghost', href: '#/mall/cart' }, `담은 것 ${readCart().length}`)), hints, ...(TALK && !shop ? [chips, h('div', { class: 'ly ly-quick' }, h('div', { class: 'ly-two' }, h('a', { class: 'btn btn--line', href: '#/mall/cart' }, '장바구니'), h('a', { class: 'btn btn--line', href: '#/mall/my' }, '내 가게'))), tabs, placeLine(), special, perk] : [tabs, shop ? null : placeLine(), special, perk, chips]), h('div', { class: 'ml-bar' }, count, sort, filter), list, h('a', { class: 'ml-open', href: '#/mall/my' }, h('b', {}, '내 가게 열기'), h('small', {}, '상품을 올리고 상세 페이지를 블록으로 꾸며요'))); if (!back) arrive(list); // 처음 본 상품 목록만 차례로
  }
  const off1 = new AbortController(); // 다른 화면으로 옮기기 직전(누르는 순간)의 자리를 적는다
  addEventListener('click', () => { if (ready) history.replaceState({ kkb: 0, ...history.state, mall: { q, only, view, y: Math.max(scroller()?.scrollTop ?? 0, scrollY) } satisfies Spot }, ''); }, { capture: true, signal: off1.signal });
  page.dispose = () => { gone = true; off1.abort(); clearInterval(timer); };
  void load().then(() => { ready = true; const y = back?.y; if (y) for (const ms of [0, 150, 400]) setTimeout(() => { const m = scroller(); if (!gone && Math.max(m?.scrollTop ?? 0, scrollY) < 8) { m?.scrollTo(0, y); scrollTo(0, y); } }, ms); }); // 화면이 붙고 맨 위로 돌린 뒤에 맞춘다
  return page;
}
/** 옆으로 넘기는 사진 줄 + '2 / 5' 표시 */
function reel(items: HTMLElement[], cls: string, label: string) {
  const strip = h('div', { class: cls, tabindex: 0, role: 'group', 'aria-label': label }, ...items), n = h('span', { class: 'ml-count num', 'aria-hidden': 'true' }, items.length > 1 ? `1 / ${items.length}` : '');
  strip.onscroll = () => { n.textContent = `${Math.round(strip.scrollLeft / Math.max(1, strip.clientWidth)) + 1} / ${items.length}`; };
  return h('div', { class: 'ml-reel' }, strip, items.length > 1 ? n : null);
}
/** 사진 크게 보기: 누른 사진이 그 자리에서 커지고, 여러 장이면 옆으로 넘긴다 */
const zoom = (e: Event, list: readonly string[], i: number, alt: string) => openPics(list.map((s) => ({ src: photoSrc(s), alt })), i, '상품 사진', (e.currentTarget as Element).parentElement!.children);
const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, DAYS = '일월화수목금토';
function couponList(s: Shop, mine: readonly string[]) {
  const now = Date.now(); return h('ul', { class: 'ml-coupons' }, ...s.coupons.filter((c) => c.until > now).map((c) => { const b = btn(mine.includes(c.id) ? '받았어요' : '받기', 'btn--sm', async () => { await mall.claim(c.id); b.textContent = tr('받았어요'); b.disabled = true; toast('할인권을 받았어요. 주문할 때 자동으로 골라 드려요.'); }, { disabled: mine.includes(c.id) }); return h('li', {}, h('span', {}, h('b', {}, raw(c.title)), h('small', {}, c.min ? `${fmtNum(c.min)}원부터 쓸 수 있어요` : '금액 제한 없음', c.kind === 'first' ? h('span', {}, raw(' · '), '이 가게 첫 주문') : c.kind === 'shipping' ? h('span', {}, raw(' · '), '배송비 무료') : c.kind === 'tier' ? h('span', {}, raw(' · '), `${fmtWon(c.spendFrom ?? 0)} 넘게 산 손님`) : c.kind === 'partner' ? h('span', {}, raw(' · '), '제휴 가게에서 산 손님') : c.kind === 'again' ? h('span', {}, raw(' · '), `90일에 ${c.visits ?? 2}번 넘게 온 손님`) : c.kind === 'birthday' ? h('span', {}, raw(' · '), '생일이 든 달') : c.kind === 'member' ? h('span', {}, raw(' · '), '월정액 회원') : null)), b); }));
}
export const shopHead = (s: Shop, mine: readonly string[]) => h('section', { class: 'ml-shop' }, s.cover ? h('img', { class: 'ml-cover', src: photoSrc(s.cover), alt: '' }) : null, h('div', { class: 'ml-who' }, s.logo ? h('img', { src: photoSrc(s.logo), alt: '' }) : null, h('div', {}, h('h2', {}, raw(s.name)), h('p', {}, raw(s.intro)))), s.notice ? said(s.notice, s.rich, 'ml-say') : null, h('small', {}, `${hm(s.open)}부터 ${hm(s.close)}까지`, s.offDays.length ? ` · ${s.offDays.map((d) => DAYS[d]).join(', ')}요일 쉼` : ''), couponList(s, mine));

/** 매장 톡: '톡 문의 받기'를 켠 가게의 판매자와 가게 문의 방을 열고 상품 카드를 먼저 보낸다. 판매자 아이디는 서버가 준다 */
async function talkShop(shop: Shop, p: Product) {
  const x = await api.raw<{ mx: string; name: string; ticket: string }>('GET', `/v1/mall/shops/${encodeURIComponent(shop.id)}/talk`), t = await import('../talk/session.ts'), c = t.client;
  if (!c) throw new Error(tr('톡에 로그인한 뒤 다시 눌러 주세요.'));
  if (x.mx === c.session.userId) throw new Error(tr('내 가게예요.'));
  const r = await (await import('./shops.ts')).shopRoom(c, { id: `mall:${shop.id}`, name: x.name, face: '', owner: x.mx, ticket: x.ticket }), price = p.sale || p.price;
  await c.event(r.id, 'm.room.message', { msgtype: 'm.text', body: `[${tr('구매 문의')}] ${p.name} ${fmtWon(price)}\n${x.name} ${location.origin}${location.pathname}#/mall/i/${encodeURIComponent(p.id)}`, 'com.kkakkabatalk.ask': { shop: `mall:${shop.id}`, item: p.id, price, kind: 'buy' } }, t.txnId());
  location.hash = t.roomHref(r.id);
}
export function mallItemPage(id: string): Page {
  const el = h('div', { class: 'ml' }), page: Page = { el, title: '상품' };
  async function load() {
    set(el, loading(4)); let d: Detail, mine: string[], f: Front; try { const fp = mall.front(); d = await mall.item(id); f = await fp; mine = f.coupons; } catch (e) { set(el, isOff(e) ? empty('없는 상품이에요', '팔지 않게 되었거나 주소가 달라요.', h('a', { class: 'btn', href: '#/mall' }, '쇼핑몰 보기')) : retryView(() => void load())); return; }
    const { product: p, shop } = d, now = Date.now(); sawItem(p.id); told('shop', shop.id, 'item', p.id); let key = p.variants.length === 1 ? p.variants[0]!.key : '', qty = 1;
    const buy = async (go: boolean): Promise<void> => { if (p.variants.length && !key) { pickSheet(go); return; } if (stockOf(p, key) < qty) throw new Error('남은 수량보다 많아요.'); const { had, room } = roomFor(readCart(), p, key), over = qty > room; if (over && !go) throw new Error(fullText(had, room)); if (room) saveCart(putLine(readCart(), { id: p.id, key, qty: Math.min(qty, room) })); if (over) toast(fullText(had, room)); if (go) location.hash = '#/mall/cart'; else toast('장바구니에 담았어요.'); };
    const ask = () => { const t = h('textarea', { class: 'inp', rows: 4, maxlength: 500, 'aria-label': '궁금한 점' }), f = richField(t, '상품 문의'), secret = h('input', { type: 'checkbox' }); const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '상품 문의'), f.el, h('label', { class: 'ml-check' }, secret, '가게 주인만 보기'), btn('보내기', 'btn--block', async () => { if (f.empty()) throw new Error('궁금한 점을 적어 주세요.'); await mall.ask(p.id, f.body(), secret.checked); m.close(); toast('문의를 보냈어요.'); void load(); })), { label: '상품 문의' }); };
    const act = (a: 'cart' | 'ask' | 'shop' | 'coupon') => { if (a === 'cart') void buy(false).catch(showError); else if (a === 'ask') ask(); else if (a === 'shop') location.hash = `#/mall?shop=${encodeURIComponent(shop.id)}`; else openModal(h('div', { class: 'sheet' }, h('h2', {}, '할인권 받기'), couponList(shop, mine)), { label: '할인권 받기' }); };
    const sum = h('b', { class: 'num', 'aria-live': 'polite' }), left = h('small', {}), n = h('b', { class: 'num' }), draw = () => { n.textContent = String(qty); sum.textContent = fmtWon(priceOf(p, now, key, qty) * qty); const s = stockOf(p, key); left.textContent = tr(s < 1 ? '품절이에요' : s <= 5 ? `${s}개 남았어요` : ''); };
    const picked: string[] = p.options.map(() => ''), selects = p.options.map((o, i) => { const one = p.options.length === 1, at = h('b', {}), s = h('div', { class: 'ml-opt', role: 'group', 'aria-label': o.name }, h('p', {}, raw(o.name), ' ', at), h('div', {}, ...o.values.map((v) => { const b = h('button', { type: 'button', 'aria-pressed': 'false', disabled: !p.variants.some((x) => x.key.split(' / ')[i] === v && x.stock > 0) }, h('span', {}, raw(v)), one ? h('small', { class: 'num' }, fmtWon(priceOf(p, now, v))) : null); b.onclick = () => { picked[i] = v; at.textContent = v; for (const x of s.querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === b)); key = picked.every(Boolean) ? picked.join(' / ') : ''; draw(); }; if (picked[i] = p.variants.length === 1 ? v : '') { at.textContent = v; b.setAttribute('aria-pressed', 'true'); } return b; }))); return s; });
    // 옵션을 안 고르고 담기·주문을 누르면 아래에서 옵션 창을 올린다. 닫으면 고른 칸을 제자리로 돌려놓는다
    const pickSheet = (go: boolean) => { const home = selects[0]?.parentElement, qtyRow = home?.querySelector('.ml-qty') ?? null;
      const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '옵션 고르기'), ...selects, ...(qtyRow ? [qtyRow] : []), btn(go ? '바로 주문' : '담기', 'btn--block btn--lg', async () => { if (!key) { selects[picked.findIndex((x) => !x)]?.querySelector<HTMLElement>('button:enabled')?.focus(); throw new Error('옵션을 모두 골라 주세요.'); } await buy(go); m.close(); })),
        { label: '옵션 고르기', onClose: () => home?.prepend(...selects, ...(qtyRow ? [qtyRow] : [])) }); };
    const step = (by: number, label: string, sign: string) => h('button', { type: 'button', class: 'od-q', 'aria-label': label, onclick: () => { qty = Math.max(1, Math.min(MAX_QTY, stockOf(p, key) || 1, qty + by)); draw(); } }, raw(sign));
    const photos = reel(p.photos.map((s, i) => h('button', { type: 'button', class: 'ml-zoomable', 'aria-label': tr(`${i + 1}번째 사진 크게 보기`), onclick: (e: Event) => zoom(e, p.photos, i, p.name) }, h('img', { src: photoSrc(s), alt: i ? '' : p.name, loading: i ? 'lazy' : 'eager' }))), 'ml-photos', `${p.name} 사진`), soon = pickupFrom(shop, p.prep, now), body = h('div', { class: 'ml-long' }, pageView(p.page, act)), more = h('button', { type: 'button', class: 'btn btn--ghost btn--block' }, '상세 설명 펼치기'); more.onclick = () => { body.classList.add('is-open'); more.remove(); };
    const like = h('button', { type: 'button', class: 'ml-heart', 'aria-pressed': String(liked().includes(p.id)), 'aria-label': '찜', onclick: () => like.setAttribute('aria-pressed', String(toggleLike(p.id))) }, lucide('heart')), share = iconBtn(() => lucide('share-2'), '공유', async () => { const url = `${location.origin}${location.pathname}#/mall/i/${encodeURIComponent(p.id)}`; if (navigator.share) await navigator.share({ title: p.name, url }).catch(() => {}); else await navigator.clipboard.writeText(url).then(() => toast('상품 주소를 복사했어요.'), () => toast('주소를 복사하지 못했어요.', 'err')); });
    const review = btn('후기 쓰기', 'btn--ghost', async () => { const ed = await import('../mall/editor.ts'), pics: string[] = [], thumbs = h('div', { class: 'pe-thumbs' }), drawPics = () => set(thumbs, ...pics.map((s, i) => h('button', { type: 'button', 'aria-label': `${i + 1}번째 사진 빼기`, onclick: () => { pics.splice(i, 1); drawPics(); } }, h('img', { src: photoSrc(s), alt: '' }), raw('✕'))), pics.length < 5 ? btn('사진 더하기', 'btn--ghost', () => ed.choosePhotos(true, ([x]) => { if (x && pics.length < 5 && !pics.includes(x)) pics.push(x); drawPics(); })) : null); drawPics(); const s = h('select', { class: 'inp', 'aria-label': '별점' }, ...[5, 4, 3, 2, 1].map((x) => h('option', { value: x }, raw('★'.repeat(x))))), t = h('textarea', { class: 'inp', rows: 4, maxlength: 500, 'aria-label': '후기' }), f = richField(t, '후기 쓰기'); const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '후기 쓰기'), s, f.el, /* 분류 길을 주는 서버부터 사진을 받는다 */ p.categoryPath ? thumbs : null, btn('올리기', 'btn--block', async () => { if (f.empty()) throw new Error('후기를 적어 주세요.'); if (ed.uploading) throw new Error('사진을 다 올린 뒤에 다시 눌러 주세요.'); await mall.review(p.id, Number(s.value), f.body(), pics); m.close(); void load(); })), { label: '후기 쓰기' }); });
    const day = (at: number) => raw(new Date(at).toLocaleDateString(locale())), personal = shop.sellerType === 'personal', law: [string, string][] = [['상호', shop.name], ['판매자', personal ? tr('개인 판매자') : ''], ['대표자', shop.owner], ['사업자등록번호', shop.bizNo], ['통신판매업 신고', shop.mailOrderNo], ['주소', shop.address], ['연락처', shop.phone]];
    const tell = h('section', {}, h('h2', {}, '상세 설명'), body, more),
      says = h('section', {}, h('div', { class: 'ml-h' }, h('h2', {}, `후기 ${d.reviews.length}`), d.canReview ? review : null), d.reviews.length ? sumUp(d.reviews) : null, d.reviews.length ? h('ul', { class: 'ml-says' }, ...d.reviews.map((r) => h('li', {}, h('p', {}, stars(r.stars), ' ', raw(r.name), ' ', h('small', {}, day(r.at))), said(r.text, r.rich), reviewTools(p.id, r), r.photos?.length ? h('div', { class: 'pe-thumbs' }, ...r.photos.map((s, i) => h('button', { type: 'button', 'aria-label': `후기 사진 ${i + 1} 크게 보기`, onclick: (e: Event) => zoom(e, r.photos!, i, tr('후기 사진')) }, h('img', { src: photoSrc(s), alt: '', loading: 'lazy' })))) : null))) : h('p', { class: 'muted' }, '아직 후기가 없어요. 물건을 찾아간 사람만 쓸 수 있어요.'), reviewRule('mall')),
      asks = h('section', {}, h('div', { class: 'ml-h' }, h('h2', {}, `문의 ${d.asks.length}`), featureOn('shoptalk') && shop.talkAsk ? btn('톡 문의', '', async () => { told('shop', shop.id, 'talk'); await talkShop(shop, p); }) : null, btn('문의하기', 'btn--ghost', ask)), h('ul', { class: 'ml-says' }, ...d.asks.map((a) => h('li', {}, h('p', {}, raw(a.name), ' ', h('small', {}, day(a.at))), a.secret && !a.mine ? h('p', {}, '가게 주인만 볼 수 있는 문의예요.') : said(a.text, a.rich), a.answer && (!a.secret || a.mine) ? said(a.answer, a.answerRich, 'ml-ans') : null)))),
      sell = h('section', {}, h('h2', {}, '파는 곳'), h('dl', { class: 'ml-law' }, ...law.filter(([k, v]) => v && (!personal || k === '상호' || k === '판매자')).flatMap(([a, v]) => [h('dt', {}, a), h('dd', {}, raw(v))])), h('p', { class: 'muted' }, '까까바톡은 거래 당사자가 아니에요. 상품과 환불은 가게가 책임져요.'), personal ? h('p', { class: 'muted' }, '개인 판매자에게는 사업자에게 적용되는 소비자 보호가 적용되지 않을 수 있어요.') : null);
    const jump = (to: HTMLElement) => to.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    const tabs = h('nav', { class: 'ml-jump', 'aria-label': '상품 화면 바로 가기' }, ...([['상품 설명', tell], [`후기 ${d.reviews.length}`, says], [`문의 ${d.asks.length}`, asks], ['파는 곳', sell]] as [string, HTMLElement][]).map(([t, to]) => h('button', { type: 'button', onclick: () => jump(to) }, t)));
    set(el, photos, p.photos.length > 1 ? h('div', { class: 'ml-pick' }, ...p.photos.map((s, i) => h('button', { type: 'button', 'aria-label': `${i + 1}번째 사진 보기`, onclick: () => photos.firstElementChild!.scrollTo({ left: i * photos.clientWidth }) }, h('img', { src: photoSrc(s), alt: '' })))) : null, h('section', { class: 'ml-head' }, h('div', { class: 'ml-h' }, h('a', { href: `#/mall?shop=${encodeURIComponent(shop.id)}` }, raw(shop.name)), share), h('h1', {}, raw(p.name)), p.reviews ? h('button', { type: 'button', class: 'ml-rate', onclick: () => jump(says) }, stars(p.stars), h('span', {}, `후기 ${p.reviews}개`)) : null, price(p, now),
        h('ul', { class: 'ml-way' }, h('li', {}, lucide('store'), soon ? `${pickupText(new Date(soon).toISOString())}부터 찾아갈 수 있어요` : '지금은 찾아갈 수 있는 시간이 없어요'), shop.shipping ? h('li', {}, lucide('truck'), h('span', {}, `택배 배송비 ${fmtWon(shop.shipping.base)}`, shop.shipping.freeFrom ? ` · ${fmtWon(shop.shipping.freeFrom)}부터 무료` : null)) : null)),
      h('section', { class: 'ml-buy' }, ...selects, h('div', { class: 'ml-qty' }, step(-1, '하나 빼기', '−'), n, step(1, '하나 더하기', '+'), left, sum), featureOn('giftshop') && canGift(p, shop, featureOn('goodsshop')) && stockOf(p) > 0 ? btn('친구에게 선물하기', 'btn--ghost btn--block', async () => { if (p.variants.length && !key) throw new Error('옵션을 모두 골라 주세요.'); (await import('./gift-shop.ts')).sendGift(p, shop, key, qty); }) : null),
      shop.coupons.length ? h('section', {}, h('h2', {}, '할인권'), couponList(shop, mine)) : null,
      p.goods ? goodsNote(p) : null, tabs,
      tell, p.facts.length ? h('section', {}, h('h2', {}, '상품 정보'), h('table', { class: 'pb-table' }, h('tbody', {}, ...p.facts.map(([a, b]) => h('tr', {}, h('th', { scope: 'row' }, raw(a)), h('td', {}, raw(b))))))) : null,
      says, asks, sell,
      ...related(p, f, now),
      h('div', { class: 'ml-act' }, like, btn('담기', 'btn--ghost', () => buy(false), { disabled: stockOf(p) < 1 }), btn(stockOf(p) < 1 ? '품절' : '바로 주문', '', () => buy(true), { disabled: stockOf(p) < 1 }))); draw();
    requestAnimationFrame(() => { if (body.scrollHeight <= 620) more.click(); });
  }
  void load(); return page;
}

/** 후기 요약: 평균과 별점마다 몇 명인지, 손님이 올린 사진 모아 보기. 받은 후기로만 센다 */
function sumUp(rs: readonly Review[]) {
  const avg = rs.reduce((n, r) => n + r.stars, 0) / rs.length, pics = rs.flatMap((r) => r.photos ?? []).slice(0, 8);
  return h('div', { class: 'ml-sum' }, h('div', { class: 'ml-avg' }, h('b', { class: 'num' }, avg.toFixed(1)), stars(avg)), h('ul', {}, ...[5, 4, 3, 2, 1].map((x) => { const c = rs.filter((r) => Math.round(r.stars) === x).length; return h('li', {}, h('span', {}, tr('{0}점').replace('{0}', String(x))), h('meter', { min: 0, max: rs.length, value: c, 'aria-label': tr('{0}점').replace('{0}', String(x)) }), h('span', { class: 'num' }, String(c))); })),
    pics.length ? h('div', { class: 'ml-pics' }, ...pics.map((s, i) => h('button', { type: 'button', 'aria-label': tr('후기 사진 {0} 크게 보기').replace('{0}', String(i + 1)), onclick: (e: Event) => zoom(e, pics, i, tr('후기 사진')) }, h('img', { src: photoSrc(s), alt: '', loading: 'lazy' })))) : null);
}
/** 상품 상세 아래: 이 가게의 다른 상품, 다른 가게의 같은 분류 상품 (품절 빼고 6개씩) */
function related(p: Product, f: Front, now: number) {
  const names = new Map(f.shops.map((s) => [s.id, s.name])), ok = f.products.filter((x) => x.id !== p.id && stockOf(x) > 0);
  const row = (title: string, xs: Product[]) => xs.length ? h('section', {}, h('div', { class: 'ml-h' }, h('h2', {}, title)), h('ul', { class: 'ml-grid is-row' }, ...xs.slice(0, 6).map((x) => card(x, names.get(x.shopId) ?? '', now)))) : null;
  return [row('이 가게의 다른 상품', ok.filter((x) => x.shopId === p.shopId)), row('비슷한 상품', ok.filter((x) => x.shopId !== p.shopId && x.category === p.category))];
}

export function mallCartPage(): Page {
  let disposed = false, loadId = 0, ordering = false, jump: ReturnType<typeof setTimeout> | undefined;
  const el = h('div', { class: 'ml' }), page: Page = { el, title: '장바구니', dispose: () => { disposed = true; loadId++; clearTimeout(jump); } }; let kept: Front | null = null;
  /** 수량을 바꿀 때는 받아 둔 상품 목록으로 바로 다시 그린다(깜박임·맨 위로 튐 없이). 주문 충돌 때만 새로 받는다 */
  async function load(fresh = true) {
    if (disposed || ordering) return;
    const my = ++loadId, current = () => !disposed && my === loadId;
    let f: Front; if (!fresh && kept) f = kept; else { set(el, loading(3)); try { f = await mall.front(); } catch (e) { if (current()) set(el, isOff(e) ? off() : retryView(() => void load())); return; } }
    if (!current()) return; kept = f;
    const products = new Map(f.products.map((p) => [p.id, p])), now = Date.now(), cart = readCart(), gone = cart.filter((l) => !products.has(l.id));
    if (gone.length) { saveCart(cart.filter((l) => products.has(l.id))); toast(`팔지 않게 된 상품 ${gone.length}개를 뺐어요.`); }
    const change = (l: CartLine, qty: number) => { if (disposed || ordering) return; saveCart(putLine(readCart(), { ...l, qty }, true)); void load(false).then(() => { if (disposed) return; const n = [...el.querySelectorAll<HTMLElement>('[data-q]')].find((x) => x.dataset.q === l.id + l.key); if (n) roll(n, qty > l.qty); }); };
    const drop = (l: CartLine) => { const was = readCart(); change(l, 0); undo('장바구니에서 뺐어요.', () => { saveCart(was); void load(false); }); };
    const groups = f.shops.flatMap((s) => { const t = cartTotals(cart.filter((l) => products.get(l.id)?.shopId === s.id), products, now); return t.rows.length ? [{ s, t }] : []; });
    if (!groups.length) { set(el, empty('장바구니가 비어 있어요', '마음에 드는 상품을 담아 보세요.', h('a', { class: 'btn', href: '#/mall' }, '쇼핑몰 보기'))); return; }
    const bens = new Map<string, Benefits>(); await Promise.all(groups.filter(({ s }) => s.coupons.some((c) => f.coupons.includes(c.id) && (c.kind === 'first' || c.kind === 'tier'))).map(async ({ s }) => { const b = await mall.benefits(s.id).catch(() => null); if (b) bens.set(s.id, b); }));
    if (!current()) return;
    set(el, ...groups.map(({ s, t }) => {
      const mine = s.coupons.filter((c) => f.coupons.includes(c.id)), ben = bens.get(s.id), coupon = h('select', { class: 'inp', 'aria-label': '할인권' }); let picked: string | null = null;
      const soon = pickupFrom(s, Math.max(...t.rows.map((r) => r.p.prep)), now), when = h('input', { class: 'inp', type: 'datetime-local', step: 600, value: soon ? kstInput(soon) : '', min: soon ? kstInput(soon) : '', max: kstInput(now + 7 * 86_400_000) }), memo = h('input', { class: 'inp', maxlength: 100, placeholder: '가게에 남길 말 (선택)', 'aria-label': '가게에 남길 말' }), bill = h('dl', { class: 'ml-bill' }), chosen = () => mine.find((x) => x.id === coupon.value);
      const seat = featureOn('tableorder') && (s.tables ?? 0) >= Number(tableOf(s.id) || 999) ? tableOf(s.id) : '';
      const zip = h('input', { class: 'inp', inputmode: 'numeric', maxlength: 5, autocomplete: 'postal-code', value: placeOf()?.zip ?? '' }), way = h('select', { class: 'inp' }, seat ? h('option', { value: 'table' }, tr('테이블 {0}번에서 먹기').replace('{0}', seat)) : null, h('option', { value: 'pickup', disabled: !soon }, '찾아가기'), s.shipping ? h('option', { value: 'ship' }, '택배로 받기') : null); if (seat) way.value = 'table'; else if (s.shipping && !soon) way.value = 'ship';
      const atSeat = () => way.value === 'table';
      // 받을 매장: 장소별 재고가 있는 상품을 찾아갈 때. 모든 상품에 있는 장소만 고를 수 있다
      const spots = featureOn('placestock') && t.rows.some((r) => r.p.places?.length) ? t.rows.filter((r) => r.p.places?.length).map((r) => r.p.places!.map((x) => x.name)).reduce((a, b) => a.filter((x) => b.includes(x))) : [];
      const store = h('select', { class: 'inp', 'aria-label': '받을 매장' }, h('option', { value: '' }, '어디든 (가게가 정해요)'), ...spots.map((x) => h('option', { value: x }, raw(x)))) as HTMLSelectElement, storeRow = h('label', { class: 'field' }, '받을 매장', store);
      const delivery = () => !!s.shipping && way.value === 'ship', goods = () => { const c = chosen(); return c && c.kind !== 'shipping' ? couponCut(c, t.total, now, 0, ben) : 0; }, fee = () => delivery() ? shipFee(s.shipping!, zip.value, t.total - goods()) : null;
      const whole = () => delivery() && isZip(zip.value) ? shipFee(s.shipping!, zip.value, t.total).total : 0, cut = () => { const c = chosen(); return c ? couponCut(c, t.total, now, whole(), ben) : 0; }; // 배송비 할인권은 배송비 전부를 깎는다
      const drawCoupons = () => { const keep = picked ?? bestCoupon(mine, t.total, now, whole(), ben)?.c.id ?? ''; set(coupon, h('option', { value: '' }, '할인권 쓰지 않기'), ...mine.map((c) => { const v = couponCut(c, t.total, now, whole(), ben); return h('option', { value: c.id, disabled: !v }, raw(c.title), v ? ` (-${fmtWon(v)})` : c.kind === 'shipping' ? ' (택배로 받을 때)' : ' (조건이 안 맞아요)'); })); coupon.value = keep; if (coupon.selectedOptions[0]?.disabled !== false) coupon.value = ''; };
      const go = slideBtn('밀어서 주문하기', async () => {
        if (disposed || ordering || !current()) return;
        ordering = true; el.inert = true; let reload = false, placed = false;
        try { const f = fee(); if (f ? !isZip(zip.value) : !atSeat() && !when.value) throw new Error(f ? '우편번호 다섯 자리를 적어 주세요.' : '찾으러 갈 시각을 골라 주세요.'); try { await mall.order({ shopId: s.id, lines: t.rows.map(({ id, key, qty }) => ({ id, key, qty })), couponId: coupon.value, expectTotal: t.total - cut() + (f?.total ?? 0), ...(f ? { shipping: { zip: zip.value } } : atSeat() ? { table: seat, tableKey: seatOf(s.id).key } : { pickupAt: `${when.value}:00+09:00`, ...(store.value ? { place: store.value } : {}) }), memo: memo.value.trim() }); } catch (e) { if (e instanceof ApiFailure && e.status === 409) reload = true; throw e; }
          placed = true; saveCart(readCart().filter((l) => !t.rows.some((r) => r.id === l.id && r.key === l.key)));
          if (disposed) return;
          toast('주문했어요. 매장이 확인하면 상태가 바뀌어요'); celebrate(go); jump = setTimeout(() => { if (!disposed) location.hash = '#/orders'; }, 700);
        } catch (e) { if (!disposed) { if (e instanceof ApiFailure || !(e instanceof Error)) showError(e); else toast(e.message, 'err'); } }
        finally { if (!placed) { ordering = false; el.inert = false; } if (reload) void load(); }
      }, { what: '주문하기', disabled: t.rows.some((r) => !r.ok) || !soon && !s.shipping && !seat });
      const zipRow = h('div', { class: 'field' }, h('label', {}, '받을 곳의 우편번호', zip), findAddress((a) => { zip.value = a.zip; zip.dispatchEvent(new Event('input')); })), whenRow = h('label', { class: 'field' }, '찾으러 갈 시각 (한국 시각)', when), pay = h('p', { class: 'muted' });
      const draw = () => { drawCoupons(); const c = cut(), f = fee(); zipRow.hidden = !f; whenRow.hidden = !!f || atSeat(); storeRow.hidden = !!f || atSeat(); pay.textContent = tr(atSeat() ? '앱에서는 돈을 받지 않아요. 다 먹고 매장에서 결제해요.' : f ? '앱에서는 돈을 받지 않아요. 자세한 주소와 돈 내는 방법은 주문한 뒤 가게와의 대화에서 정해요.' : '앱에서는 돈을 받지 않아요. 매장에서 결제하고 받아 가세요.'); const row = (a: string, v: string, cls = '') => [h('dt', { class: cls }, a), h('dd', { class: `num ${cls}` }, v)]; set(bill, ...row('상품 값', fmtWon(t.list)), ...(t.saved ? row('상품 할인', `-${fmtWon(t.saved)}`) : []), ...(c ? row('할인권', `-${fmtWon(c)}`) : []), ...(f ? row('배송비', isZip(zip.value) ? fmtWon(f.total) : tr('우편번호를 적으면 나와요')) : []), ...row(f ? '가게에 낼 돈' : '매장에서 낼 돈', fmtWon(t.total - c + (f && isZip(zip.value) ? f.total : 0)), 'is-sum')); }; coupon.onchange = () => { picked = coupon.value; draw(); }; way.onchange = zip.oninput = draw; draw();
      return h('section', { class: 'sheet' }, h('h2', {}, raw(s.name)), h('ul', { class: 'ml-lines' }, ...t.rows.map((r) => { const li = h('li', { class: r.ok ? '' : 'is-bad' }, r.p.photos[0] ? h('img', { src: photoSrc(r.p.photos[0]), alt: '' }) : null, h('div', {}, h('a', { href: `#/mall/i/${encodeURIComponent(r.id)}` }, raw(r.p.name)), r.key ? h('small', {}, raw(r.key)) : null, r.ok ? null : h('small', { class: 'ml-bad' }, r.stock ? `${r.stock}개만 남았어요` : '품절이에요'), h('b', { class: 'num' }, fmtWon(r.sum)),
        h('span', { class: 'ml-qty' }, h('button', { type: 'button', class: 'od-q', 'aria-label': `${r.p.name} 하나 빼기`, onclick: () => change(r, r.qty - 1) }, raw('−')), h('b', { class: 'num', 'data-q': r.id + r.key }, raw(String(r.qty))), h('button', { type: 'button', class: 'od-q', 'aria-label': `${r.p.name} 하나 더하기`, disabled: r.qty >= r.stock, onclick: () => change(r, r.qty + 1) }, raw('+')), btn('빼기', 'btn--ghost btn--sm', () => drop(r))))); swipeAway(li, () => drop(r)); return li; })), mine.length ? h('label', { class: 'field' }, '할인권 (가장 많이 깎이는 것을 골랐어요)', coupon) : null, s.shipping || seat ? h('label', { class: 'field' }, '받는 방법', way) : null, whenRow, spots.length ? storeRow : null, zipRow, memo, bill, go, pay);
    }));
  }
  void load(); return page;
}

/** 모든 가게 할인권을 한곳에서 받기(추천 친구 위 가게 톡 줄의 '쿠폰') */
export async function openAllCoupons() {
  const f = await mall.front(), now = Date.now(), mine = new Set(f.coupons), list = h('ul', { class: 'ml-coupons' });
  const rows = f.shops.filter((s) => s.status === 'APPROVED').flatMap((s) => s.coupons.filter((c) => c.until > now).map((c) => ({ s, c })));
  const big = (c: Shop['coupons'][number]) => c.off || c.pct * 1000; // 정률은 대략 만 원 기준으로 견준다
  let order: 'big' | 'soon' = 'big';
  const draw = () => set(list, ...(rows.length ? [...rows].sort((a, b) => order === 'big' ? big(b.c) - big(a.c) : a.c.until - b.c.until).map(({ s, c }) => {
    const got = mine.has(c.id), b = btn(got ? '받았어요' : '쿠폰 받기', 'btn--sm', async () => { await mall.claim(c.id); mine.add(c.id); b.textContent = tr('받았어요'); b.disabled = true; toast('할인권을 받았어요. 주문할 때 자동으로 골라 드려요.'); }, { disabled: got });
    return h('li', {}, s.logo ? h('img', { class: 'ml-logo', src: photoSrc(s.logo), alt: '' }) : null, h('span', {}, h('b', { class: 'ml-off' }, c.off ? `${fmtWon(c.off)} 할인` : `${c.pct}% 할인`), h('small', {}, raw(s.name), ' · ', raw(c.title)), c.min ? h('small', {}, `${fmtNum(c.min)}원 이상`) : null), b);
  }) : [h('li', { class: 'muted' }, '지금 받을 수 있는 가게 할인권이 없어요.')]));
  const sort = h('select', { class: 'inp', 'aria-label': '정렬', onchange: () => { order = sort.value === 'soon' ? 'soon' : 'big'; draw(); } }, h('option', { value: 'big' }, '할인 큰 순'), h('option', { value: 'soon' }, '마감 가까운 순'));
  draw(); openModal(h('div', { class: 'sheet' }, h('h2', {}, '가게 할인권'), sort, list), { label: '가게 할인권' });
}
