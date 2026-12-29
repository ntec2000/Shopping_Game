/**
 * 톡 앱 홈의 아래쪽. 12-28에 링크 차례로 다시 놓으면서 홈에서 빠졌던 것을 모아 '내 가게 등록하기'와 '즐길거리' 사이에 둔다.
 * 링크에 있는 구역의 차례는 바꾸지 않는다(docs/화면_기준_1228.md). 첫 화면을 늦추지 않게 나중에 받는다
 */
import { api } from '../api/index.ts';
import { homeBanners } from '../market/widgets.ts';
import type { Overview } from '../perks/rules.ts';
import { adFeed } from '../ui/ads.ts';
import { h, raw, set } from '../ui/dom.ts';
import { emoji3d } from '../ui/emoji3d.ts';
import { featureOn, routeOn } from '../ui/features.ts';
import { icGift } from '../ui/icons.ts';
import { installed, openInstall } from '../ui/install.ts';
import { memCard } from '../ui/mem-card.ts';
import { loadStores, productArt } from '../ui/stores.ts';
import { hotFirst, todayBadge } from '../ui/today.ts';
import { fortuneCard, lastDrawCard, strip } from './home-top.ts';

/** 홈에서 바로 가던 메뉴. 꺼진 메뉴는 빠진다 */
export const QUICK: readonly (readonly [string, string, string])[] = [
  ['#/gifts', '🎁', '선물하기'], ['#/parcels', '📦', '택배 조회'], ['#/orders', '🧾', '내 주문'], ['#/stores', '🏪', '매장'],
  ['#/nearby', '📍', '동네 매장'], ['#/mall', '🛒', '쇼핑몰'], ['#/favorites', '❤️', '찜'], ['#/wallet', '👛', '쿠폰 지갑'],
  ['#/live', '🔨', '실시간 경매'], ['#/game', '🛍️', '쇼핑게임'], ['#/auction2', '🏺', '이색 경매'], ['#/haggle', '💬', '흥정'],
  ['#/prize', '🎟️', '경품 응모'], ['#/exchange', '💸', '포인트 보내기'], ['#/goals', '🐷', '목표 모으기'], ['#/trivia', '❓', '상식 퀴즈'],
  ['#/club', '🤝', '모임'], ['#/story', '📸', '마이 스토리'], ['#/ai', '🧠', 'AI 비서'], ['#/arcade', '🕹️', '미니 게임'],
];
const quick = () => h('nav', { class: 'ly-fun', 'aria-label': '바로가기' }, ...QUICK.filter(([x]) => routeOn(x)).map(([href, em, n]) => h('a', { href }, emoji3d(em, 28), h('span', {}, n))));
const head = (title: string, href: string, go: string) => h('div', { class: 'ly-h' }, h('h2', {}, title), h('a', { href }, go));

/** 동네 매장을 갤러리 게시판 모양으로: 2칸 격자에 사진 한 장 크게, 그 아래 이름과 한 줄. 날마다 다른 매장부터 */
function storeGallery(): HTMLElement {
  const grid = h('div', { class: 'sg-grid' }), box = h('section', { class: 'sg', 'aria-labelledby': 'sg-store', hidden: true }, h('div', { class: 'd-h' }, h('h2', { id: 'sg-store' }, '동네 매장'), h('a', { href: '#/stores' }, '모두 보기')), grid);
  void loadStores().then(({ stores }) => {
    const day = stores.length ? Math.floor(Date.now() / 86_400_000) % stores.length : 0, list = [...stores.slice(day), ...stores.slice(0, day)].slice(0, 6);
    grid.classList.toggle('is-one', list.length === 1); set(grid, ...list.map((s) => { const it = s.items.find((i) => i.img) ?? s.items[0]; return h('a', { class: 'sg-card', href: `#/store/${encodeURIComponent(s.id)}` }, h('span', { class: 'sg-pic' }, it ? productArt(it, s.hue) : null), h('b', {}, raw(s.name)), h('small', {}, raw(s.slogan || s.type))); }));
    box.hidden = !list.length;
  }).catch(() => {});
  return box;
}
/** 쇼핑몰 상품을 3칸 사진 격자로. 쇼핑몰이 꺼져 있거나 상품이 없으면 숨긴다. 첫 화면을 늦추지 않게 나중에 불러온다 */
function mallGallery(): HTMLElement {
  const grid = h('div', { class: 'sg-grid sg-grid--3' }), box = h('section', { class: 'sg', 'aria-labelledby': 'sg-mall', hidden: true }, h('div', { class: 'd-h' }, h('h2', { id: 'sg-mall' }, '쇼핑몰 새 상품'), h('a', { href: '#/mall' }, '쇼핑몰 가기')), grid);
  if (!routeOn('#/mall')) return box;
  void Promise.all([import('../mall/api.ts'), import('../mall/view.ts'), import('../mall/product.ts')]).then(async ([{ mall }, { photoSrc }, { priceOf }]) => {
    const front = await mall.front(), list = front.products.filter((p) => p.photos[0]).slice(0, 9);
    grid.classList.toggle('is-one', list.length === 1); set(grid, ...list.map((p) => h('a', { class: 'sg-card', href: `#/mall/i/${encodeURIComponent(p.id)}` }, h('span', { class: 'sg-pic' }, h('img', { src: photoSrc(p.photos[0]!), alt: '', loading: 'lazy', decoding: 'async' })), h('b', {}, raw(p.name)), h('small', { class: 'num' }, `${priceOf(p, front.now).toLocaleString('ko-KR')}원`))));
    box.hidden = !list.length;
  }).catch(() => {});
  return box;
}
const FAV = 'kkb-fav-later';
/** 즐겨찾기: 바탕 화면에 아이콘 만들기. 아이콘으로 열었거나 닫은 지 7일이 안 됐으면 숨긴다 */
function favCard(): HTMLElement | null {
  let later = 0; try { later = Number(localStorage.getItem(FAV)) || 0; } catch { /* 저장소를 못 쓰면 그대로 보인다 */ }
  if (installed() || Date.now() - later < 7 * 86_400_000) return null;
  const card = h('div', { class: 'k-fav' }, h('button', { type: 'button', class: 'k-fav__go', onclick: () => void openInstall() }, h('span', { 'aria-hidden': 'true' }, '★'), h('span', {}, h('b', {}, '즐겨찾기'), h('small', {}, '바탕 화면에 아이콘을 만들어 앱처럼 열어요'))),
    h('button', { type: 'button', class: 'k-fav__x', 'aria-label': '7일 동안 숨기기', onclick: () => { try { localStorage.setItem(FAV, String(Date.now())); } catch { /* 저장 못 해도 지금은 닫는다 */ } card.remove(); } }, '×'));
  return card;
}
/** 오늘의 공개 게임 한 장 */
const HERO = ['ogaurelia', 'ogstorm', 'ogsunny', 'ogneonroad', 'ogtinyplanet', 'ogskyline', 'ogsurf'];
function todayHero(): HTMLElement {
  const box = h('a', { class: 'd-hero', href: '#/play', 'aria-label': '오늘의 게임' });
  if (!routeOn('#/play')) { box.hidden = true; return box; }
  void import('../games/open-list.ts').then(({ LIST }) => {
    const day = Math.floor((Date.now() + 9 * 3_600_000) / 86_400_000), g = LIST.find((x) => x.id === HERO[day % HERO.length]) ?? LIST[0]; if (!g) { box.hidden = true; return; }
    box.href = `#/g/${g.id}`;
    set(box, h('img', { src: `open-games/${g.id}.webp?v=${g.v}`, alt: '', width: 640, height: 360, decoding: 'async' }), h('span', { class: 'd-hero__t' }, h('small', {}, '오늘의 게임'), h('b', {}, g.name), h('span', {}, g.desc)));
  }).catch(() => { box.hidden = true; });
  return box;
}
const hotGames = () => routeOn('#/play') ? [h('div', { class: 'd-h' }, h('h2', {}, '바로 하는 게임'), h('a', { href: '#/play' }, '모두 보기')), hotFirst(h('div', { class: 'x-games' }, ...HOT.map(([id, ic, name, sub, cat]) => h('a', { class: `gx-tile gx-tile--${cat}`, href: `#/g/${id}`, 'data-today': `game:${id}` }, h('span', { class: 'gx-tile__art' }, emoji3d(ic, 48, 'is-now')), todayBadge(`game:${id}`), h('b', {}, name), h('small', {}, sub)))))] : [];
const HOT: [string, string, string, string, string][] = [['race3d', '🏎️', '네온 레이싱', '3D', '3d'], ['blocks', '🧱', '블록 낙하', '고급', 'adv'], ['bowling3d', '🎳', '3D 볼링', '3D', '3d'],
  ['gomoku', '⚫', '오목', '컴퓨터와 대결', 'board'], ['2048', '🔟', '2048', '해외 인기', 'world'], ['chess', '♟️', '체스', '보드·카드', 'board']];

/** auction: 실시간 경매 한 칸(시계는 홈이 움직인다) */
export function homeMore(auction: HTMLElement): HTMLElement[] {
  const face = h('div', { class: 'ly-late' }), left = h('div', { class: 'ly-late' });
  void Promise.all([import('../talk/session.ts'), import('../talk/profile-nudge.ts')]).then(([t, x]) => set(face, t.client ? x.profileBanner(t.client) : null), () => {});
  if (featureOn('perks')) void Promise.all([api.raw<Overview>('GET', '/v1/perks/overview'), import('./perks.ts')]).then(([o, m]) => set(left, m.todayLeft(o)), () => {});
  const luck = [routeOn('#/fortune') ? fortuneCard() : null, routeOn('#/lotto') ? lastDrawCard() : null].filter((x) => x !== null), games = hotGames();
  return [face, memCard(), head('바로가기', '#/menu', '전체 메뉴'), quick(), routeOn('#/live') ? h('section', { class: 'sheet', 'aria-label': '실시간 경매' }, auction) : null,
    storeGallery(), mallGallery(), luck.length ? h('div', { class: 'x-duo' }, ...luck) : null,
    routeOn('#/exchange') ? h('a', { class: 'k-coupon', href: '#/exchange' }, h('span', {}, h('small', {}, '까까 포인트로 받는'), h('b', {}, '1,000원 할인권'), h('small', {}, '출석·초대·광고로 받은 1,000P마다 한 장')), h('span', { class: 'k-coupon__go' }, icGift(), '바꾸기')) : null,
    strip(), left, homeBanners(), favCard(), adFeed(0), todayHero(), ...games].filter((x): x is HTMLElement => !!x);
}
/** 홈 맨 아래의 내 위젯 (12-28 사용자가 정한 자리) */
export const homeWidgets = () => { const box = h('div', { class: 'ly-late' }); void import('../ui/widgets.ts').then((m) => box.append(m.widgetBoard('home')), () => {}); return box; };
