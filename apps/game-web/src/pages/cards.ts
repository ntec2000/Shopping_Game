/** 카드 뉴스 (#/cards, #/cards/아이디) */
import '../cards.css';
import { h, set } from '../ui/dom.ts';
import { emoji3d } from '../ui/emoji3d.ts';
import type { Page } from '../ui/shell.ts';
import { earn } from '../ui/earn.ts';
import { CATS, DECKS, turnOf, type Deck } from '../market/card-news.ts';

const tile = (d: Deck) => h('a', { class: 'cn-tile', href: `#/cards/${d.id}`, 'data-c': CATS.indexOf(d.cat) }, emoji3d(d.em, 56), h('small', {}, d.cat), h('b', {}, d.title));
/** 쇼핑과 더보기 앞쪽에 놓는 한 줄 */
export const cardStrip = () => h('section', { class: 'cn-strip', 'aria-label': '카드 뉴스' }, h('h2', {}, '카드 뉴스', h('a', { href: '#/cards' }, '모두 보기')), h('div', {}, ...turnOf(Math.floor((Date.now() + 9 * 3_600_000) / 86_400_000)).map(tile)));
export function cardsPage(id?: string): Page {
  const d = DECKS.find((x) => x.id === id); let cat = '';
  if (d) {
    const list = h('ol', { class: 'cn-deck', tabindex: 0, 'aria-label': d.title }, ...d.cards.map(([t, s], i) => h('li', { 'data-c': CATS.indexOf(d.cat) }, h('small', {}, `${i + 1} / ${d.cards.length}`), i === 0 ? emoji3d(d.em, 96) : null, h('h2', {}, t), h('p', {}, s))));
    const last = new IntersectionObserver(([x]) => { if (x?.isIntersecting) { last.disconnect(); void earn('news'); } }, { root: list, threshold: .6 }); last.observe(list.lastElementChild!);
    const move = (n: number) => list.scrollBy({ left: n * list.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    return { el: h('div', { class: 'cn' }, h('h1', {}, d.title), list, h('div', { class: 'cn-act' }, h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => move(-1) }, '이전'), h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => move(1) }, '다음')),
      d.go ? h('a', { class: 'btn btn--block', href: d.go[0] }, d.go[1]) : null, h('a', { class: 'btn btn--ghost btn--block', href: '#/cards' }, '다른 카드 뉴스')), title: '카드 뉴스' };
  }
  const pills = h('div', { class: 'pc-pills', role: 'group', 'aria-label': '분류' }), grid = h('div', { class: 'cn-grid' });
  const paint = () => { set(pills, ...['', ...CATS].map((x) => h('button', { type: 'button', 'aria-pressed': String(x === cat), onclick: () => { cat = x; paint(); } }, x || '모두'))); set(grid, ...DECKS.filter((x) => !cat || x.cat === cat).map(tile)); };
  paint(); return { el: h('div', { class: 'cn' }, pills, grid), title: '카드 뉴스' };
}
