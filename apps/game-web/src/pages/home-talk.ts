/**
 * 톡 앱의 홈. 위에서부터: 동네·가게 모두 보기·중고나눔 → 찾기 → 업종 줄 → 광고 한 칸 → 주문 다섯 칸 → 동네 인기 특가 → 매장 광고 영상
 * → 내 가게 등록하기 → 내 위젯·오늘의 미션 → 예전 홈의 나머지(home-more.ts) → 즐길거리(게임 전부) → 내 위젯. 차례와 자리는 docs/화면_기준_1228.md
 */
import '../lay.css';
import { api } from '../api/index.ts';
import type { Sale } from '../market/types.ts';
import { ALL_ITEMS, MENU } from '../menu/catalog.ts';
import { BIZ_CATS } from '../menu/biz-cats.ts';
import { adRotor, type Slide } from '../ui/ad-rotor.ts';
import { AD_ART, loadAds, safeHref, watchAd } from '../ui/ads.ts';
import { dealTile, town } from '../ui/deal-tile.ts';
import { fmtNum, h, raw, set, toast, tr } from '../ui/dom.ts';
import { emoji3d } from '../ui/emoji3d.ts';
import { featureOn, routeOn } from '../ui/features.ts';
import { icPlay } from '../ui/icons.ts';
import { orderBlock } from '../ui/order-block.ts';
import { loadStores, productArt } from '../ui/stores.ts';
import { loading } from './common.ts';

const talk = async () => (await import('../talk/session.ts').catch(() => null))?.client ?? null;
/** 업종 열다섯에 들지 않는 가게 종류(talk/app/shop.ts CATS). 가게 찾기에서 그 종류만 모아 연다 */
const MORE_CATS = [['home', '🏠', '부동산'], ['move', '📦', '이사·인테리어'], ['repair', '🔧', '수리·청소'], ['car', '🚗', '렌터카']] as const;
/** 즐길거리 앞쪽 열두 칸. 나머지는 전체 메뉴의 게임 차례 그대로 */
const FIRST = ['#/play', '#/memory', '#/shoot', '#/quiz', '#/g/pmcross', '#/g/pmcandle', '#/g/pmpop', '#/g/pmjuice', '#/g/pmtiles', '#/roulette', '#/lotto', '#/fortune'];
/** 홈에 까는 게임. 경매와 쇼핑게임은 아래 메뉴에 따로 있어 뺀다 */
export function funItems() {
  const rest = MENU.find((g) => g.id === 'game')?.subs.flatMap((s) => s.items) ?? [], all = [...FIRST.map((x) => ALL_ITEMS.find((i) => i.href === x)).filter((x) => !!x), ...rest];
  return [...new Map(all.map((i) => [i.href, i])).values()].filter((i) => routeOn(i.href) && !/^#\/(live|auction2|haggle|game)\b/.test(i.href));
}
const NAMES: Record<string, string> = { '#/roulette': '원판 돌리기', '#/lotto': '행운 번호', '#/fortune': '운세' };

export function talkTop(auction: () => HTMLElement) {
  const dealsName = h('h2', {}), where = h('button', { class: 'ly-town', type: 'button' }), name = () => { set(where, h('span', {}, '📍 ', town() ? raw(town()) : '동네 고르기'), h('span', { 'aria-hidden': 'true' }, '▾')); dealsName.textContent = town() ? tr('{0} 인기 특가').replace('{0}', town()) : tr('동네 인기 특가'); };
  const moved = () => { name(); void fill(); };
  where.onclick = () => void import('../ui/region-sheet.ts').then((m) => m.openRegion(moved)); name();
  const q = h('input', { class: 'inp', type: 'search', 'aria-label': '가게·상품·업종 검색', placeholder: '가게·상품·업종 검색', autocomplete: 'off', enterkeyhint: 'search', maxlength: 40 }), find = h('form', { class: 'ly-find', role: 'search' }, q, h('button', { type: 'submit', class: 'btn' }, '검색'));
  find.addEventListener('submit', (e) => { e.preventDefault(); const w = q.value.trim(); if (!w) { q.focus(); return; } void import('./places.ts').then((m) => m.openFind(w, moved)); });
  const chips = h('nav', { class: 'ly-chips', 'aria-label': '업종' }, ...BIZ_CATS.map((b) => h('button', { type: 'button', onclick: () => void import('./places.ts').then((m) => m.openBiz(b.id)) }, emoji3d(b.em, 24), h('span', {}, b.name))),
    ...MORE_CATS.map(([cat, em, name]) => h('a', { href: `#/shops?cat=${cat}` }, emoji3d(em, 24), h('span', {}, name))), h('a', { href: '#/shops?do=ask' }, emoji3d('🙋', 24), h('span', {}, '일 맡기기')), h('a', { href: '#/categories' }, '업종 전체 ›'));

  const ad = h('div', { class: 'ly-adbox' }), grid = h('div', { class: 'd-grid' }, loading(2)), none = h('p', { class: 'muted', hidden: true }, '아직 올라온 특가가 없어요. 가게가 특가를 올리면 여기에 보여요.');
  const sales = featureOn('timesale') ? api.raw<{ sales: Sale[] }>('GET', '/v1/timesales').then((x) => x.sales, () => [] as Sale[]) : Promise.resolve([] as Sale[]);
  const goods = Promise.all([loadStores(), sales]).then(([{ stores }, sale]) => {
    const day = stores.length ? Math.floor(Date.now() / 86_400_000) % stores.length : 0, turn = [...stores.slice(day), ...stores.slice(0, day)]; // 날마다 다른 매장부터
    return [ // 할인 표시는 매장이 등록한 타임세일에만
      ...sale.slice(0, 4).map((t) => { const s = stores.find((x) => x.id === t.storeId); return dealTile({ href: `#/store/${t.storeId}`, kind: '', pic: productArt(s?.items.find((i) => i.img && t.title.includes(i.name)) ?? { id: '', name: t.title, price: 0, emoji: '🏷️' }, s?.hue ?? 70), tag: '타임세일', hot: true, shop: t.storeName ?? '', name: t.title, now: t.salePrice, was: t.normalPrice }); }),
      ...turn.flatMap((s) => s.items[0]?.img ? [dealTile({ href: `#/store/${s.id}`, kind: '', pic: productArt(s.items[0], s.hue), shop: s.name, name: s.items[0].name, now: s.items[0].price })] : [])];
  }).catch(() => [] as HTMLElement[]);
  const ads = loadAds().then((l) => l.filter((a) => a.slot === 'top').map((a): Slide => ({ tag: a.why ? '맞춤 광고' : a.label ?? '광고', brand: '까까바톡', title: a.title, desc: a.body ?? '', href: safeHref(a.href) ?? '#/ad-info', cta: a.cta ?? '자세히 보기', pic: emoji3d(AD_ART[a.href?.split('?')[0] ?? ''] ?? '🎁', 40), seen: (el) => watchAd(el, a) })), () => [] as Slide[]);
  let turn = 0;
  const fill = async () => {
    const t = ++turn, [near, items, banners] = await Promise.all([talk().then(async (c) => c ? (await import('./shops.ts')).homeShops(c) : null).catch(() => null), goods, ads]); if (t !== turn) return;
    set(ad, adRotor([...near?.slides ?? [], ...banners].slice(0, 6)));
    const list = [...near?.cards ?? [], ...items].slice(0, 8); set(grid, ...list); none.hidden = !!list.length;
  };
  void fill();
  const orders = h('div', {}); let c: Awaited<ReturnType<typeof talk>> = null; set(orders, orderBlock(() => c)); void talk().then((x) => { c = x; if (x) set(orders, orderBlock(() => c)); });

  let picked = false; const fold = (off: boolean) => { panel.hidden = off; mission.setAttribute('aria-expanded', String(!off)); }; // 다 할 때까지 펴 두고, 직접 접거나 편 뒤에는 그대로 둔다
  const panel = h('section', { class: 'sheet ly-missions', id: 'ly-missions', 'aria-label': '오늘의 미션' }, loading(2)), done = h('span', { class: 'num' }), mission = h('button', { type: 'button', class: 'btn btn--line', 'aria-expanded': 'true', 'aria-controls': 'ly-missions', onclick: () => { picked = true; fold(!panel.hidden); } }, '🎯 ', h('span', {}, '오늘의 미션'), ' ', done, h('i', { 'aria-hidden': 'true' }, '▾'));
  // 가게가 아직 없으면 판매자센터 대신 쉬운 단계를 바로 연다
  const openShop = async (e: Event) => { e.preventDefault(); const me = await talk(), { myShops } = await import('./shops.ts'); if (!me || myShops(me).length) { location.hash = '#/shop-center'; return; } try { await (await import('./shop-open.ts')).openShopEasy(me); } catch (err) { toast(err instanceof Error ? err.message : String(err), 'err'); location.hash = '#/shop-center'; } };
  const fun = funItems(), more = h('div', { class: 'ly ly-late' }), last = h('div', { class: 'ly-late' }); // 예전 홈에 있던 나머지는 나중에 받는다
  void import('./home-more.ts').then((m) => { more.append(...m.homeMore(auction())); last.append(m.homeWidgets()); }, () => {});
  const el = h('div', { class: 'ly' },
    h('nav', { class: 'ly-nav', 'aria-label': '동네와 가게' }, where, h('a', { href: '#/shops' }, '🏪 ', h('span', {}, '가게 모두 보기')), routeOn('#/flea') ? h('a', { class: 'is-lime', href: '#/flea' }, '🧺 ', h('span', {}, '중고·나눔')) : null),
    find, chips, ad, orders,
    h('div', { class: 'ly-h' }, dealsName, h('a', { href: '#/shops' }, '누르면 매장 상품이 열려요')), grid, none,
    routeOn('#/video-ads') ? h('a', { class: 'ly-video', href: '#/video-ads' }, h('span', { class: 'ly-video__p', 'aria-hidden': 'true' }, icPlay()), h('span', {}, h('b', {}, '매장 광고 영상 보기'), h('small', {}, '내 주변 제휴 매장 영상 보고 포인트 받기')), h('i', {}, '광고')) : null,
    h('a', { class: 'btn ly-open', href: '#/shop-center', onclick: (e: Event) => void openShop(e) }, '🏪 ', h('span', {}, '내 가게 등록하기'), ' →'),
    h('div', { class: 'ly-two' }, h('a', { class: 'btn btn--line', href: '#/widgets' }, '🧩 ', h('span', {}, '내 위젯')), mission), panel, more,
    fun.length ? h('div', { class: 'ly-h' }, h('h2', {}, '즐길거리 ', h('small', {}, '자투리 시간에 게임 즐기고 포인트 받기')), h('a', { href: '#/games' }, '전체 게임')) : null,
    fun.length ? h('nav', { class: 'ly-fun', 'aria-label': '즐길거리' }, ...fun.map((i) => h('a', { href: i.href }, emoji3d(i.em, 30), h('span', {}, NAMES[i.href] ?? i.name)))) : null, last);
  return { el, missions: (count: [number, number], rows: (HTMLElement | null)[]) => { set(panel, ...rows); done.textContent = tr('{0} 완료').replace('{0}', `${fmtNum(count[0])}/${fmtNum(count[1])}`); const all = count[0] === count[1]; mission.classList.toggle('is-all', all); if (!picked) fold(all); } };
}
