/**
 * 홈 첫 화면 위쪽 (v13): 날씨·경매 시계 칩 → 로또 행운 번호(추첨기) → 오늘의 운세·지난 당첨번호 → 오늘의 즐길거리 그림 타일.
 */
import { api } from '../api/index.ts';
import { h, raw, set, tr } from '../ui/dom.ts';
import { icGift, icHome, icon, icPlay as icPlayBig, icSearch, icStore } from '../ui/icons.ts';
import { dealTile, town } from '../ui/deal-tile.ts';
import { adCarousel } from '../ui/ads.ts';
import { featureOn, routeOn } from '../ui/features.ts';
import type { Sale } from '../market/types.ts';
import { loadStores, productArt } from '../ui/stores.ts';
import { art } from '../ui/art.ts';
import { emoji3d } from '../ui/emoji3d.ts';
import { itemIcon } from '../ui/menu-icon.ts';
import { installed, openInstall } from '../ui/install.ts';
import { liveChips } from '../ui/livebar.ts';
import { ballTone, pickLine } from '../lotto/lotto.ts';
import { TALK } from '../talk/flag.ts';
import { loading } from './common.ts';
import { createDrum } from '../lotto/drum.ts';
import { hotFirst, todayBadge } from '../ui/today.ts';

export const xball = (n: number, size = '') => h('span', { class: `xb xb--${ballTone(n)}${size ? ` xb--${size}` : ''}` }, n);

/** 하루 동안 같은 번호 (기기·날짜로 정한 씨앗) */
function seeded(seed: string) {
  let x = [...seed].reduce((a, c) => Math.imul(a ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
  return (n: number) => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x % n; };
}
function deviceId() { try { let v = localStorage.getItem('kkb-dev'); if (!v) { v = crypto.randomUUID(); localStorage.setItem('kkb-dev', v); } return v; } catch { return 'x'; } }
const kstDate = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
export const todayLucky = () => pickLine([], [], seeded(`${kstDate()}:${deviceId()}`));

/** 지난 회차 번호로 다음 회차 번호를 짐작 (동행복권: 토요일 추첨) */
function heroCard(): { el: HTMLElement; dispose: () => void } {
  const nums = todayLucky();
  const cv = h('canvas', { 'aria-hidden': 'true' });
  const kicker = h('span', { class: 'x-hero__k' }, '오늘의 번호');
  const el = h('a', { class: 'x-hero', href: '#/lotto', 'aria-label': `로또 행운 번호. 오늘의 번호 ${nums.join(', ')}. 추첨기 돌리러 가기` },
    kicker,
    h('p', { class: 'x-hero__t' }, '로또', h('em', {}, '행운 번호')),
    h('div', { class: 'x-hero__balls' }, ...nums.map((n) => xball(n))),
    h('p', { class: 'x-hero__note' }, '지난 당첨 통계로 만든 재미 번호예요 · 당첨을 보장하지 않아요'),
    h('span', { class: 'x-hero__cta' }, '추첨기 돌리기 ▶'), cv);
  const drum = createDrum(cv, { mini: true });
  void api.lottoDraws().then((d) => { const last = d.draws.reduce((m, r) => Math.max(m, r[0]), 0); if (last && !d.sample) kicker.textContent = tr(`${last + 1}회에 맞춘 번호`); }).catch(() => {});
  return { el, dispose: () => drum.dispose() };
}

/** 운세 카드: 사주 계산(음력 달력 포함)은 무거워서 나중에 불러온다 */
function fortuneCard(): HTMLElement {
  const [, m, d] = kstDate().split('-').map(Number);
  const box = h('a', { class: 'x-card', href: '#/fortune' }, h('span', { class: 'x-card__ic' }, emoji3d('🔮', 40)), h('p', { class: 'x-card__k' }, `오늘의 운세 · ${m}월 ${d}일`), h('p', { class: 'x-card__t' }, '오늘의 기운'), h('p', { class: 'x-card__s' }, '띠·별자리·타로 보기 →'));
  void Promise.all([import('../fortune/calc.ts'), import('../fortune/profile.ts')]).then(([{ personal, todayCommon }, { readProfile }]) => {
    const now = new Date(), b = readProfile(), c = todayCommon(now);
    if (!b) { box.replaceChildren(h('span', { class: 'x-card__ic' }, emoji3d('🔮', 40)), h('p', { class: 'x-card__k' }, `오늘의 운세 · ${m}월 ${d}일`), h('p', { class: 'x-card__t' }, `${c.pillar}일`),
      h('p', { class: 'x-card__s' }, `${c.el}의 기운이 도는 날`, h('br', {}), '생일 넣고 내 운세 보기 →')); return; }
    const p = personal(b, now), money = p.areas[0]!;
    box.replaceChildren(h('span', { class: 'x-card__ic' }, emoji3d('☀️', 40)), h('p', { class: 'x-card__k' }, `오늘의 운세 · ${m}월 ${d}일`), h('p', { class: 'x-card__t' }, `${p.zodiac.animal}띠 운세`),
      h('div', { class: 'x-meter', role: 'img', 'aria-label': `재물운 5점 중 ${money.v}점` }, ...[1, 2, 3, 4, 5].map((i) => h('i', { class: i <= money.v ? 'on' : '' }))),
      h('p', { class: 'x-card__s' }, p.relation.title, h('br', {}), `행운의 숫자 ${p.lucky.number} · 타로 보기 →`));
  }).catch(() => {});
  return box;
}

function lastDrawCard(): HTMLElement {
  const t = h('p', { class: 'x-card__t' }, '불러오는 중'), row = h('div', { class: 'x-row' }), k = h('p', { class: 'x-card__k' }, '지난 당첨번호');
  void api.lottoDraws().then((d) => {
    const r = [...d.draws].sort((a, b) => b[0] - a[0])[0];
    if (!r) { t.textContent = tr('업데이트 중'); return; }
    k.textContent = tr(`지난 당첨번호 · ${r[0]}회${d.sample ? ' (예시)' : ''}`); t.textContent = tr(r[1] ? r[1] : '최근 회차');
    row.replaceChildren(...(r.slice(2, 8) as number[]).map((n) => xball(n, 'sm')), h('span', { class: 'lx-plus', 'aria-hidden': 'true' }, '+'), xball(r[8], 'sm'));
  }).catch(() => { t.textContent = tr('잠시 후 다시'); });
  return h('a', { class: 'x-card', href: '#/lotto?tab=history' }, k, t, row, h('p', { class: 'x-card__s' }, '회차별 번호 · 통계 보기 →'));
}

/** 오늘의 즐길거리: 그림 타일 10개, 5칸 2줄 (첫 칸은 라임, 마지막은 전체 메뉴 — 쿠팡·네이버 바로가기 격자 방식) */
export const ENJOY: [string, string, string, string][] = [ // 주소, 3D 그림(이모지), 이름, 설명
  ['#/lotto', '🍀', '로또', '행운 번호'], ['#/fortune', '🔮', '운세', '오늘·타로'], ['#/play', '🎮', '게임', '40종+'], ['#/live', '🔨', '경매', '실시간'],
  ['#/trivia', '❓', '퀴즈', '49분야'], ['#/play?tab=3d', '🏎️', '3D 게임', '레이싱·볼링'], ['#/play?tab=board', '♟️', '보드', '오목·바둑'], ['#/prize', '🎁', '경품 응모', '매장 룰렛'],
  ['#/haggle', '💬', '흥정', '가격 깎기'], ['#/menu', 'all', '전체', '메뉴 전체'],
];
/** 톡 앱의 쇼핑 탭에서는 쇼핑 먼저. 게임·운세는 다른 탭에 있다 */
const SHOP: typeof ENJOY = [
  ['#/stores', '🏪', '매장', '둘러보기'], ['#/nearby', '📍', '동네', '가까운 곳'], ['#/live', '🔨', '경매', '실시간'], ['#/haggle', '💬', '흥정', '가격 깎기'], ['#/exchange', '🎟️', '포인트', '앱으로 보내기'],
  ['#/orders', '🧾', '내 주문', '픽업 예약'], ['#/favorites', '❤️', '찜', '단골 소식'], ['#/wallet', '👛', '쿠폰 지갑', 'QR'], ['#/prize', '🎁', '경품 응모', '매장 룰렛'], ['#/menu', 'all', '전체', '메뉴 전체'],
];
function tiles(list = ENJOY, label = '오늘의 즐길거리'): HTMLElement {
  return h('nav', { class: 'x-tiles', 'aria-label': label },
    ...list.map(([href, ic, name, sub]) => h('a', { class: 'x-tile', href }, h('span', { class: 'x-tile__ic' }, ic === 'all' ? art('all', 30) : itemIcon(href, ic, 26)), name, h('small', {}, sub))));
}

/** 카드 뉴스 한 줄. 첫 화면을 늦추지 않게 나중에 받는다 */
export const strip = () => { const box = h('div', {}); void import('./cards.ts').then((m) => { box.append(m.cardStrip()); }, () => {}); return box; };
/** 시안의 업종 여덟 칸 */
const pin = icon('M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z', 'M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'), down = icon('M7 10l5 5 5-5'), wrench = icon('M15 4a5 5 0 0 0-5 6.5L4 16.5 7.5 20l6-6A5 5 0 0 0 20 8l-3 3-3.5-.5L13 7z'), building = icon('M5 20V5h9v15', 'M14 10h5v10', 'M3 20h18', 'M8 9h3', 'M8 13h3');
const box = icon('M4 8l8-4 8 4v8l-8 4-8-4z', 'M4 8l8 4 8-4', 'M12 12v8');
const truck = icon('M3 6h11v10H3z', 'M14 9h4l3 3v4h-7', 'M7 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', 'M17 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4z'), fork = icon('M7 3v18', 'M4 3v5a3 3 0 0 0 6 0V3', 'M17 21V3c-3 2-3 8 0 10');
const KINDS: [string, string, () => SVGElement][] = [['food', '음식', fork], ['truck', '푸드트럭', truck], ['market', '전통시장', icStore], ['move', '이사/인테리어', wrench], ['repair', '에어컨수리', icon('M12 3v18', 'M4 7.5l16 9', 'M20 7.5l-16 9')], ['sport', '필라테스', icon('M12 6a2 2 0 1 0 0-4 2 2 0 0 0 0 4z', 'M4 9l8 1 8-1', 'M12 10v5', 'M8 21l4-6 4 6')], ['home', '부동산', building], ['home', '원룸임대', icHome]];
/** 톡 앱 홈. 시안 차례 그대로: 동네, 특가 배너, 업종 여덟 칸, 동네 인기 특가. 쇼핑몰은 그 아래에 둔다 */
function shopTop(): HTMLElement {
  const place = h('span', {}, town() ? raw(town()) : '내 동네 정하기'), where = h('button', { class: 'd-town', type: 'button', onclick: () => void import('./shops.ts').then((s) => s.townForm(() => { set(place, town() ? raw(town()) : '내 동네 정하기'); void fill(); })) }, pin(), place, down());
  const ban = h('div', {}, adCarousel('top')), grid = h('div', { class: 'd-grid' }), more = h('a', { href: '#/shops' }, '누르면 매장 톡이 바로 열려요');
  const sales = featureOn('timesale') ? api.raw<{ sales: Sale[] }>('GET', '/v1/timesales').then((x) => x.sales, () => [] as Sale[]) : Promise.resolve([] as Sale[]);
  const goods = Promise.all([loadStores(), sales]).then(([{ stores }, sale]) => {
    const day = stores.length ? Math.floor(Date.now() / 86_400_000) % stores.length : 0, turn = [...stores.slice(day), ...stores.slice(0, day)]; // 날마다 다른 매장부터
    return [ // 할인 표시는 매장이 등록한 타임세일에만
      ...sale.slice(0, 6).map((t) => { const s = stores.find((x) => x.id === t.storeId); return dealTile({ href: `#/store/${t.storeId}`, kind: '', pic: productArt(s?.items.find((i) => i.img && t.title.includes(i.name)) ?? { id: '', name: t.title, price: 0, emoji: '🏷️' }, s?.hue ?? 70), tag: '타임세일', hot: true, shop: t.storeName ?? '', name: t.title, now: t.salePrice, was: t.normalPrice }); }),
      ...[0, 1, 2].flatMap((n) => turn.flatMap((s) => s.items[n]?.img ? [dealTile({ href: `#/store/${s.id}`, kind: '', pic: productArt(s.items[n]!, s.hue), shop: s.name, name: s.items[n]!.name, now: s.items[n]!.price })] : []))].slice(0, 14);
  }).catch(() => [] as HTMLElement[]);
  // 판매자가 알리는 자리. 첫 화면을 늦추지 않게 나중에 받고, 가게 특가가 적으면 매장 상품으로 채운다
  const fill = async () => {
    const [near, items] = await Promise.all([Promise.all([import('./shops.ts'), import('../talk/session.ts')]).then(([s, t]) => t.client ? s.homeShops(t.client) : null).catch(() => null), goods]);
    if (near?.banners.length) set(ban, h('div', { class: 'd-ban', role: 'group', 'aria-label': '오늘의 동네 특가' }, ...near.banners));
    const list = [...near?.cards ?? [], ...items].slice(0, 8); set(grid, ...list); grid.classList.toggle('is-one', list.length === 1); dealsHead.hidden = grid.hidden = !list.length; // 비어 있으면 제목째 숨긴다
  };
  const filled = Promise.race([fill(), new Promise((ok) => setTimeout(ok, 3000))]); // 가게 소식이 늦어도 3초 뒤에는 아래쪽을 보인다
  const q = h('input', { type: 'search', 'aria-label': '매장과 상품 검색', placeholder: '매장이나 상품을 찾아보세요', autocomplete: 'off', enterkeyhint: 'search', maxlength: 40 }), find = h('form', { class: 'k-find', role: 'search' }, icSearch(), q);
  find.addEventListener('submit', (e) => { e.preventDefault(); location.hash = `#/stores?q=${encodeURIComponent(q.value.trim())}`; });
  const dealsHead = h('div', { class: 'd-h' }, h('h2', {}, '동네 인기 특가'), more); dealsHead.hidden = grid.hidden = true;
  // 가게가 아직 없으면 판매자센터 대신 쉬운 단계를 바로 연다
  const openEasy = async (e: Event) => { e.preventDefault(); const c = (await import('../talk/session.ts').catch(() => null))?.client, { myShops } = await import('./shops.ts'); if (!c || myShops(c).length) { location.hash = '#/shop-center'; return; } try { await (await import('./shop-open.ts')).openShopEasy(c); } catch (err) { const { toast } = await import('../ui/dom.ts'); toast(err instanceof Error ? err.message : String(err), 'err'); location.hash = '#/shop-center'; } };
  // 순서: 내 가게 알리기(+게임 바로가기 하나) → 판매자 광고 → 인기 상품 → 동네 매장 → 쇼핑몰 → … → 게임은 맨 아래
  const lead = h('div', { class: 'd-lead' }, h('a', { class: 'd-lead__main', href: '#/shop-center', onclick: (e: Event) => void openEasy(e) }, icStore(), h('span', {}, h('b', {}, '내 가게 알리기'), h('small', {}, '사업자가 아니어도 누구나 무료로 올려요'))), routeOn('#/play') ? h('a', { class: 'd-lead__game', href: '#/play' }, icPlayBig(), h('b', {}, '게임')) : null);
  const wait = loading(3), el = h('div', { class: 'k-shop' }, h('div', { class: 'd-town-w' }, where), find, lead, wait, ban, dealsHead, grid, storeGallery(), mallGallery(), adVideoCard(), favCard(), h('nav', { class: 'd-fast', 'aria-label': '선물과 배송' }, ...([['#/gifts', icGift, '선물하기', '교환권과 선물함'], ['#/orders', truck, '배달 주문', '주문과 배달 상태'], ['#/parcels', box, '택배 조회', '송장으로 찾기']] as const).map(([href, ic, n, w]) => h('a', { href }, ic(), h('b', {}, n), h('small', {}, w)))), h('nav', { class: 'd-kinds', 'aria-label': '업종' }, ...KINDS.map(([k, n, ic]) => h('a', { href: `#/shops?cat=${k}` }, ic(), n))),
    h('div', { class: 'sh-top' }, h('a', { class: 'btn btn--ghost', href: '#/shops' }, '가게 모두 보기')),
    // 전체 메뉴에서 꺼낸 대표 메뉴를 구역 사이사이에
    picks([['#/live', '🔨', '실시간 경매', '15분마다 열려요'], ['#/game', '🛍️', '쇼핑게임', '흥정하고 깎아요'], ['#/auction2', '🎁', '이색 경매', '오늘의 경매품']]),
    h('div', { class: 'd-h' }, h('h2', {}, '쇼핑과 즐길거리'), h('a', { href: '#/menu' }, '전체 메뉴')), tiles(SHOP, '쇼핑 바로가기'),
    picks([['#/club', '🤝', '모임', '동네·취미 커뮤니티'], ['#/flea', '🧺', '벼룩시장', '중고·나눔·구해요'], ['#/roulette', '🎡', '원판 돌리기', '하루 한 번 무료']]),
    routeOn('#/fortune') || routeOn('#/lotto') ? h('div', { class: 'x-duo' }, routeOn('#/fortune') ? fortuneCard() : null, routeOn('#/lotto') ? lastDrawCard() : null) : null,
    h('a', { class: 'k-coupon', href: '#/exchange', 'data-feature': 'exchange' }, h('span', {}, h('small', {}, '까까 포인트로 받는'), h('b', {}, '1,000원 할인권'), h('small', {}, '출석·초대·광고로 받은 1,000P마다 한 장')), h('span', { class: 'k-coupon__go' }, icGift(), '바꾸기')), strip(),
    picks([['#/trivia', '❓', '상식 퀴즈', '풀고 포인트'], ['#/missions', '🎯', '오늘의 미션', '활동별 적립'], ['#/ai', '🧠', 'AI 비서', '무엇이든 물어보기']]),
    picks([['#/story', '📸', '마이 스토리', '친구 소식 보기'], ['#/arcade', '🎮', '미니 게임', '한 판에 포인트'], ['#/goals', '🐷', '목표 모으기', '포인트 저금통']]),
    todayHero(), ...hotGames()); // 게임 카드는 매장·쇼핑몰 아래로
  void filled.catch(() => {}).finally(() => wait.remove());
  return el;
}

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
/** 전체 메뉴의 분류마다 꺼낸 대표 메뉴 카드 한 줄. 꺼진 메뉴는 빼고, 하나도 없으면 줄도 없다 */
const picks = (list: [string, string, string, string][]) => { const on = list.filter(([href]) => routeOn(href)); return on.length ? h('nav', { class: 'k-reps', 'aria-label': '대표 메뉴' }, ...on.map(([href, ic, n, w]) => h('a', { href }, itemIcon(href, ic, 26), h('b', {}, n), h('small', {}, w)))) : null; };
const FAV = 'kkb-fav-later';
/** 즐겨찾기: 바탕 화면에 아이콘 만들기. 아이콘으로 열었거나 닫은 지 7일이 안 됐으면 숨긴다 */
function favCard(): HTMLElement | null {
  let later = 0; try { later = Number(localStorage.getItem(FAV)) || 0; } catch { /* 저장소를 못 쓰면 그대로 보인다 */ }
  if (installed() || Date.now() - later < 7 * 86_400_000) return null;
  const card = h('div', { class: 'k-fav' }, h('button', { type: 'button', class: 'k-fav__go', onclick: () => void openInstall() }, h('span', { 'aria-hidden': 'true' }, '★'), h('span', {}, h('b', {}, '즐겨찾기'), h('small', {}, '바탕 화면에 아이콘을 만들어 앱처럼 열어요'))),
    h('button', { type: 'button', class: 'k-fav__x', 'aria-label': '7일 동안 숨기기', onclick: () => { try { localStorage.setItem(FAV, String(Date.now())); } catch { /* 저장 못 해도 지금은 닫는다 */ } card.remove(); } }, '×'));
  return card;
}
/** 영상 광고 보기를 앞에 크게. 볼 영상이 없어도 공식 채널 영상이 있어 늘 보인다 (적립 판정은 서버) */
export function adVideoCard(): HTMLElement {
  const sub = h('small', {}, '까까바 공식 영상 보기'), card = h('a', { class: 'k-adv', href: '#/video-ads', hidden: !routeOn('#/video-ads') }, h('span', { class: 'k-adv__play', 'aria-hidden': 'true' }, icPlayBig()), h('span', {}, h('b', {}, '영상 광고 보기'), sub), h('span', { class: 'k-adv__tag' }, '광고'));
  if (routeOn('#/video-ads')) void api.videoFeed().then((all: { rewarded?: boolean; ad?: boolean; src?: string | null }[]) => { const list = all.filter((v) => v.ad && v.src); if (!list.length) return; const left = list.filter((v) => !v.rewarded).length; sub.textContent = left ? tr('오늘 볼 수 있는 영상 {0}편 · 끝까지 보면 포인트').replace('{0}', String(left)) : tr('오늘 영상은 다 봤어요. 내일 또 만나요'); }, () => {});
  return card;
}
/** 바로 시작하는 게임 줄. 모두 보기는 게임 목록으로 */
/** 홈 맨 위의 큰 자리: 오늘의 공개 게임 한 장. 목록은 나중에 받아 첫 화면을 늦추지 않는다 */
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
export function homeTop(): { el: HTMLElement; dispose: () => void } {
  if (TALK) return { el: shopTop(), dispose: () => {} };
  const hero = heroCard();
  const el = h('div', { class: 'x-top' },
    liveChips(), hero.el,
    h('div', { class: 'x-duo' }, fortuneCard(), lastDrawCard()),
    h('h2', { class: 'x-h' }, '오늘의 즐길거리', h('a', { href: '#/play' }, '전체 보기 ›')), tiles(),
    strip(), h('h2', { class: 'x-h' }, '인기 게임', h('a', { href: '#/play' }, '전체 ›')),
    h('div', { class: 'x-games' }, ...HOT.map(([id, ic, name, sub, cat]) => h('a', { class: `gx-tile gx-tile--${cat}`, href: `#/g/${id}` }, h('span', { class: 'gx-tile__art' }, emoji3d(ic, 48)), h('b', {}, name), h('small', {}, sub)))));
  return { el, dispose: hero.dispose };
}
