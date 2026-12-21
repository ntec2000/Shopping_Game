/**
 * 홈 첫 화면 위쪽 (v13): 날씨·경매 시계 칩 → 로또 행운 번호(추첨기) → 오늘의 운세·지난 당첨번호 → 오늘의 즐길거리 그림 타일.
 */
import { api } from '../api/index.ts';
import { fmtWon, h, raw, tr } from '../ui/dom.ts';
import { icGift, icSearch } from '../ui/icons.ts';
import { adCarousel } from '../ui/ads.ts';
import { featureOn } from '../ui/features.ts';
import type { Sale } from '../market/types.ts';
import { loadStores, productArt } from './play.ts';
import { art } from '../ui/art.ts';
import { emoji3d } from '../ui/emoji3d.ts';
import { liveChips } from '../ui/livebar.ts';
import { ballTone, pickLine } from '../lotto/lotto.ts';
import { TALK } from '../talk/flag.ts';
import { createDrum } from '../lotto/drum.ts';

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
    if (!r) { t.textContent = tr('자료 준비 중'); return; }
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
  ['#/stores', '🏪', '매장', '둘러보기'], ['#/nearby', '📍', '동네', '가까운 곳'], ['#/live', '🔨', '경매', '실시간'], ['#/haggle', '💬', '흥정', '가격 깎기'], ['#/exchange', '🎟️', '할인권', '포인트로'],
  ['#/orders', '🧾', '내 주문', '픽업 예약'], ['#/favorites', '❤️', '찜', '단골 소식'], ['#/wallet', '👛', '쿠폰 지갑', 'QR'], ['#/prize', '🎁', '경품 응모', '매장 룰렛'], ['#/menu', 'all', '전체', '메뉴 전체'],
];
function tiles(list = ENJOY, label = '오늘의 즐길거리'): HTMLElement {
  return h('nav', { class: 'x-tiles', 'aria-label': label },
    ...list.map(([href, ic, name, sub]) => h('a', { class: 'x-tile', href }, h('span', { class: 'x-tile__ic' }, ic === 'all' ? art('all', 30) : emoji3d(ic, 40)), name, h('small', {}, sub))));
}

/** 카드 뉴스 한 줄. 첫 화면을 늦추지 않게 나중에 받는다 */
export const strip = () => { const box = h('div', {}); void import('./cards.ts').then((m) => { box.append(m.cardStrip()); }, () => {}); return box; };
/** 톡 앱 쇼핑 첫 화면 위쪽: 찾기 칸 → 넘기는 배너 → 두 줄 아이콘 → 할인권 → 옆으로 넘기는 상품 → 기획 띠 */
function shopTop(): HTMLElement {
  const q = h('input', { type: 'search', 'aria-label': '매장과 상품 검색', placeholder: '매장이나 상품을 찾아보세요', autocomplete: 'off', enterkeyhint: 'search', maxlength: 40 });
  const find = h('form', { class: 'k-find', role: 'search' }, icSearch(), q);
  find.addEventListener('submit', (e) => { e.preventDefault(); location.hash = `#/stores?q=${encodeURIComponent(q.value.trim())}`; });
  const row = h('div', { class: 'k-picks' }), picks = h('section', { hidden: true, 'aria-labelledby': 'k-picks' }, h('h2', { class: 'k-h', id: 'k-picks' }, '오늘 놓치기 아까운 상품'), row);
  const sales = featureOn('timesale') ? api.raw<{ sales: Sale[] }>('GET', '/v1/timesales').then((x) => x.sales, () => [] as Sale[]) : Promise.resolve([] as Sale[]);
  void Promise.all([loadStores(), sales]).then(([{ stores }, sale]) => {
    const card = (id: string | null, pic: HTMLElement, name: string, store: string | null, price: HTMLElement, pct = 0) => h('a', { class: 'k-pick', href: id ? `#/store/${id}` : '#/stores' }, h('span', { class: 'k-pick__p' }, pic, pct ? h('i', { class: 'num' }, `세일 ${pct}%`) : null), h('span', { class: 'k-pick__n' }, raw(name)), price, store ? h('small', {}, raw(store)) : null);
    const day = stores.length ? Math.floor(Date.now() / 86_400_000) % stores.length : 0, turn = [...stores.slice(day), ...stores.slice(0, day)]; // 날마다 다른 매장부터
    const list = [ // 할인 표시는 매장이 등록한 타임세일에만
      ...sale.slice(0, 6).map((t) => { const s = stores.find((x) => x.id === t.storeId); return card(t.storeId, productArt(s?.items.find((i) => i.img && t.title.includes(i.name)) ?? { id: '', name: t.title, price: 0, emoji: '🏷️' }, s?.hue ?? 70), t.title, t.storeName, h('b', { class: 'num is-sale' }, h('s', {}, fmtWon(t.normalPrice)), ' ', fmtWon(t.salePrice)), t.pct); }),
      ...[0, 1, 2].flatMap((n) => turn.flatMap((s) => s.items[n]?.img ? [card(s.id, productArt(s.items[n]!, s.hue), s.items[n]!.name, s.name, h('b', { class: 'num' }, fmtWon(s.items[n]!.price)))] : [])),
    ].slice(0, 14);
    picks.hidden = !list.length; row.replaceChildren(...list);
  }).catch(() => {});
  const near = h('div', {}); // 판매자가 알리는 자리. 첫 화면을 늦추지 않게 나중에 받는다
  void Promise.all([import('./shops.ts'), import('../talk/session.ts')]).then(async ([s, t]) => { if (t.client) near.append(await s.homeShops(t.client)); }).catch(() => {});
  return h('div', { class: 'k-shop' }, find, adCarousel('top'), near, tiles(SHOP, '쇼핑 바로가기'),
    h('a', { class: 'k-coupon', href: '#/exchange', 'data-feature': 'exchange' }, h('span', {}, h('small', {}, '까까 포인트로 받는'), h('b', {}, '1,000원 할인권'), h('small', {}, '1,000P마다 한 장씩 바꿀 수 있어요')), h('span', { class: 'k-coupon__go' }, icGift(), '바꾸기')),
    picks, strip(), h('a', { class: 'k-band', href: '#/haggle' }, emoji3d('🍜', 72), h('span', {}, h('small', {}, '흥정 경매'), h('b', {}, '말만 잘하면 더 싸게')), emoji3d('🎁', 72)));
}

const HOT: [string, string, string, string, string][] = [['race3d', '🏎️', '네온 레이싱', '3D', '3d'], ['blocks', '🧱', '블록 낙하', '고급', 'adv'], ['bowling3d', '🎳', '3D 볼링', '3D', '3d'],
  ['gomoku', '⚫', '오목', '컴퓨터와 대결', 'board'], ['2048', '🔟', '2048', '해외 인기', 'world'], ['matgo', '🎴', '맞고', '보드·카드', 'board']];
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
