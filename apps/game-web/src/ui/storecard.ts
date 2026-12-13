import type { Store } from '../api/index.ts';
import { fmtWon, h } from './dom.ts';
import { productArt } from '../pages/play.ts';

/** 매장 홍보 정보 묶음 (매장 상세·룰렛 당첨 팝업·광고 팝업에서 같이 씀) */
export function storeInfoList(s: Store): HTMLElement | null {
  const rows: [string, string | undefined][] = [['위치', s.address], ['영업', s.hours], ['문의', s.contact]];
  const list = rows.filter(([, v]) => v);
  if (!list.length && !s.tags?.length) return null;
  return h('div', { class: 'sinfo' },
    list.length ? h('dl', { class: 'sinfo__dl' }, ...list.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v!)])) : null,
    s.tags?.length ? h('p', { class: 'sinfo__tags' }, ...s.tags.map((t) => h('span', { class: 'tag' }, `#${t}`))) : null);
}

/** 팝업용 매장 카드: 대표 상품 사진, 이름·한 줄 소개, 이벤트, 정보, 매장 보러 가기 */
export function storePromoCard(s: Store, opts: { badge?: string; onGo?: () => void } = {}): HTMLElement {
  const top = s.items.slice(0, 3);
  return h('div', { class: 'spc' },
    h('div', { class: 'spc__hero' }, ...top.map((i) => productArt(i, s.hue, 'spc__art')),
      opts.badge ? h('span', { class: 'spc__badge' }, opts.badge) : null),
    h('div', { class: 'spc__body' },
      h('p', { class: 'spc__type' }, s.type),
      h('h2', { class: 'spc__name' }, s.name),
      s.slogan ? h('p', { class: 'spc__slogan' }, s.slogan) : null,
      s.promo ? h('p', { class: 'spc__promo' }, h('b', {}, '이벤트'), ' ', s.promo) : null,
      storeInfoList(s),
      top.length ? h('p', { class: 'spc__menu num' }, top.map((i) => `${i.name} ${fmtWon(i.price)}`).join(' · ')) : null,
      h('a', { class: 'btn btn--block', href: `#/store/${s.id}`, role: 'button', onclick: () => opts.onGo?.() }, '매장 보러 가기'),
      s.registered ? null : h('p', { class: 'spc__note' }, '게임용 가상 매장이에요')));
}
