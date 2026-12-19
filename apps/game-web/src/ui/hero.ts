import { api, type StoreItem } from '../api/index.ts';
import { fmtWon, h, tr } from './dom.ts';
import { featureOn } from './features.ts';
import { LIVE_PERIOD_MS, nextAuctionMs } from './shell.ts';

let pool: Promise<(StoreItem & { store: string; storeId: string })[]> | null = null;
/** 사진 있는 매장 상품 (위키미디어 자유 라이선스, credit에 출처) */
const photos = () => (pool ??= api.stores().then((c) => c.stores.flatMap((s) => s.items.filter((i) => i.img && !i.img.startsWith('data:')).map((i) => ({ ...i, store: s.name, storeId: s.id })))).catch(() => []));

/** 홈 맨 위 큰 사진 히어로: 15분마다 바뀌는 오늘의 추천 매장 상품 (경매 상품은 사진이 없어 매장 상품을 쓴다) */
export function homeHero(): HTMLElement {
  const box = h('div', { class: 'hero-slot' });
  void photos().then((list) => {
    if (!list.length) return;
    const it = list[Math.floor(Date.now() / LIVE_PERIOD_MS) % list.length]!;
    const live = featureOn('live');
    const clock = h('span', { class: 'num' });
    const tick = () => {
      const inLive = Date.now() % LIVE_PERIOD_MS < 600_000, s = Math.ceil(nextAuctionMs() / 1000);
      clock.textContent = tr(inLive ? '경매 진행 중' : `경매 ${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')} 뒤`);
    };
    let seen = false;
    tick(); const t = setInterval(() => { if (box.isConnected) { seen = true; tick(); } else if (seen) clearInterval(t); }, 1000);
    box.replaceChildren(h('a', { class: 'hero', href: `#/store/${it.storeId}`, 'aria-label': `${it.store} ${it.name} 매장 보기` },
      h('img', { class: 'hero__img', src: `./${it.img}`, alt: '', fetchpriority: 'high', decoding: 'async' }),
      it.credit ? h('span', { class: 'hero__credit' }, `사진: ${it.credit}`) : null,
      h('span', { class: 'hero__badge', 'aria-hidden': 'true' }, 'GAME', h('small', {}, '할인권 받기')),
      h('span', { class: 'hero__kicker' }, h('i', {}), live ? h('span', {}, '오늘의 추천 · ', clock) : '오늘의 추천 매장'),
      h('p', { class: 'hero__title' }, it.name),
      h('p', { class: 'hero__sub' }, `${it.store} · 게임하고 할인권 받아 가세요`),
      h('p', { class: 'hero__price num' }, h('b', {}, fmtWon(it.price)), h('span', { class: 'v-tag' }, '예시 가격')),
      h('span', { class: 'btn' }, '매장 보고 게임하기')));
  });
  return box;
}
