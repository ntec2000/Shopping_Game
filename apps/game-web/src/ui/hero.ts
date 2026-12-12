import { api, type StoreItem } from '../api/index.ts';
import { fmtWon, h } from './dom.ts';
import { featureOn } from './features.ts';
import { LIVE_PERIOD_MS, nextAuctionMs } from './shell.ts';

let pool: Promise<(StoreItem & { store: string })[]> | null = null;
/** 사진 있는 매장 상품 (위키미디어 자유 라이선스, credit에 출처) */
const photos = () => (pool ??= api.stores().then((c) => c.stores.flatMap((s) => s.items.filter((i) => i.img && !i.img.startsWith('data:')).map((i) => ({ ...i, store: s.name })))).catch(() => []));

/** 홈 맨 위 큰 사진 히어로: 15분마다 바뀌는 오늘의 경매 상품 */
export function homeHero(): HTMLElement {
  const box = h('div', { class: 'hero-slot' });
  void photos().then((list) => {
    if (!list.length) return;
    const it = list[Math.floor(Date.now() / LIVE_PERIOD_MS) % list.length]!;
    const live = featureOn('live');
    const clock = h('span', { class: 'num' });
    const tick = () => {
      const inLive = Date.now() % LIVE_PERIOD_MS < 600_000, s = Math.ceil(nextAuctionMs() / 1000);
      clock.textContent = inLive ? '지금 진행 중' : `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')} 뒤 시작`;
    };
    let seen = false;
    tick(); const t = setInterval(() => { if (box.isConnected) { seen = true; tick(); } else if (seen) clearInterval(t); }, 1000);
    box.replaceChildren(h('a', { class: 'hero', href: live ? '#/live' : '#/play', 'aria-label': `${it.name} ${live ? '실시간 경매 보기' : '게임하러 가기'}` },
      h('img', { class: 'hero__img', src: `./${it.img}`, alt: '', fetchpriority: 'high', decoding: 'async' }),
      it.credit ? h('span', { class: 'hero__credit' }, `사진: ${it.credit}`) : null,
      h('span', { class: 'hero__badge', 'aria-hidden': 'true' }, '50%', h('small', {}, '최대 할인')),
      h('span', { class: 'hero__kicker' }, h('i', {}), live ? h('span', {}, '실시간 경매 · ', clock) : '오늘의 상품'),
      h('p', { class: 'hero__title' }, it.name),
      h('p', { class: 'hero__sub' }, `${it.store} · 가상 경매 상품`),
      h('p', { class: 'hero__price num' }, h('s', {}, fmtWon(it.price)), h('b', {}, `${fmtWon(Math.round(it.price / 2 / 100) * 100)}~`)),
      h('span', { class: 'btn' }, live ? '경매 참여하기' : '게임하고 포인트 받기')));
  });
  return box;
}
