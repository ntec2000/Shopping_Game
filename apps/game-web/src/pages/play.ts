import { api, type CardItem, type Store, type StoreCatalog, type StoreItem } from '../api/index.ts';
import { fmtWon, h, set } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView } from './common.ts';

let cache: Promise<StoreCatalog> | null = null;
export const loadStores = () => (cache ??= api.stores().catch((e) => { cache = null; throw e; }));

/** 상품 그림: AI 생성 사진이 있으면 사진, 없으면 매장 색으로 만든 일러스트 카드 */
export function productArt(item: StoreItem | CardItem, hue: number, cls = 'art') {
  if (item.img) return h('img', { class: cls, src: `./${item.img}`, alt: item.name, loading: 'lazy', decoding: 'async', draggable: 'false' });
  const el = h('div', { class: `${cls} art--drawn`, role: 'img', 'aria-label': item.name }, item.emoji ? h('i', { 'aria-hidden': 'true' }, item.emoji) : null, h('span', {}, item.name));
  el.style.setProperty('--hue', String(hue));
  return el;
}

export const GAMES = [
  { href: '#/memory', name: '카드 뒤집기', desc: '같은 상품 카드 두 장을 찾아요', badge: '최대 20P', tone: 'mint' },
  { href: '#/shoot', name: '상품 격파', desc: '떨어지는 상품을 30초 동안 터뜨려요', badge: '최대 15P', tone: 'purple' },
  { href: '#/quiz', name: '가격 맞히기', desc: '매장 상품 가격을 4지선다로 맞혀요', badge: '10P', tone: 'line' },
  { href: '#/game', name: '경매 할인', desc: '깎이는 가격이 입찰가와 맞으면 낙찰', badge: '낙찰 50P', tone: 'ink' },
] as const;

export function playHubPage(): Page {
  const el = h('div', {});
  async function load() {
    set(el, loading(3));
    try {
      const [cat, st] = await Promise.all([loadStores(), api.miniStatus()]);
      const left = (n: { rewardedToday: number; dailyLimit: number }) => `오늘 보상 ${Math.max(0, n.dailyLimit - n.rewardedToday)}번 남음`;
      set(el,
        h('section', { class: 'games', 'aria-label': '게임' },
          ...GAMES.map((g) => h('a', { class: `game game--${g.tone}`, href: g.href },
            h('span', { class: 'game__badge num' }, g.badge),
            h('p', { class: 'game__name' }, g.name),
            h('p', { class: 'game__desc' }, g.desc),
            g.href === '#/memory' ? h('p', { class: 'game__left num' }, left(st.memory)) : g.href === '#/shoot' ? h('p', { class: 'game__left num' }, left(st.shoot)) : g.href === '#/quiz' ? h('p', { class: 'game__left num' }, left(st.quiz)) : null))),
        h('section', { class: 'sheet', 'aria-labelledby': 'st' },
          h('div', { class: 'sheet__head' }, h('h2', { id: 'st' }, '동네 매장 20곳'), h('a', { class: 'link', href: '#/stores' }, '모두 보기')),
          h('div', { class: 'strip' }, ...cat.stores.map((s) => storeChip(s)))),
        h('p', { class: 'notice' }, cat.notice));
    } catch { set(el, retryView(load)); }
  }
  void load();
  return { el, title: '게임' };
}

function storeChip(s: Store) {
  const first = s.items[0]!;
  return h('a', { class: 'store-chip', href: `#/store/${s.id}` }, productArt(first, s.hue, 'store-chip__art'), h('span', {}, s.name), h('small', {}, s.type));
}

export function storesPage(): Page {
  const el = h('div', {});
  async function load() {
    set(el, loading(4));
    try {
      const cat = await loadStores();
      set(el, h('section', { class: 'sheet' },
        ...cat.stores.map((s) => h('a', { class: 'lot', href: `#/store/${s.id}` },
          productArt(s.items[0]!, s.hue, 'thumb thumb--art'),
          h('div', {}, h('p', { class: 'lot__name' }, s.name), h('p', { class: 'lot__price' }, `${s.type} · 메뉴 ${s.items.length}개`)),
          h('span', { class: 'btn btn--ghost', 'aria-hidden': 'true' }, '보기')))),
        h('p', { class: 'notice' }, cat.notice));
    } catch { set(el, retryView(load)); }
  }
  void load();
  return { el, title: '가상 매장' };
}

export function storePage(id: string): Page {
  const el = h('div', {});
  const page: Page = { el, title: '매장' };
  async function load() {
    set(el, loading(3));
    try {
      const s = (await loadStores()).stores.find((x) => x.id === id);
      if (!s) { set(el, h('div', { class: 'empty' }, h('h2', {}, '없는 매장이에요'), h('a', { class: 'btn', href: '#/stores' }, '매장 목록'))); return; }
      document.querySelector('.topbar__title')?.replaceChildren(s.name);
      set(el,
        h('section', { class: 'sheet' },
          h('div', { class: 'sheet__head' }, h('h2', {}, s.name), h('span', { class: 'tag' }, s.type)),
          h('ul', { class: 'menu' }, ...s.items.map((i) => h('li', {}, productArt(i, s.hue, 'menu__art'), h('p', { class: 'menu__name' }, i.name), h('p', { class: 'menu__price num' }, fmtWon(i.price)))))),
        h('div', { class: 'cta-row' },
          h('a', { class: 'btn btn--mint btn--block', href: `#/memory?store=${s.id}`, role: 'button' }, '이 매장 카드 뒤집기'),
          h('a', { class: 'btn btn--block', href: `#/shoot?store=${s.id}`, role: 'button' }, '이 매장 상품 격파')),
        h('p', { class: 'notice' }, '게임용 가상 매장이에요. 실제로 주문할 수 없어요.'));
    } catch { set(el, retryView(load)); }
  }
  void load();
  return page;
}
