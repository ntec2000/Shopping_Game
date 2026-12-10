import { api } from '../api/index.ts';
import { fmtWon, h, set } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView, thumb } from './common.ts';

export function gameListPage(): Page {
  const el = h('div', {});
  async function load() {
    set(el, loading(4));
    try {
      const [list, active] = await Promise.all([api.auctions(), api.activeRound()]);
      set(el, 
        active ? h('section', { class: 'sheet' },
          h('div', { class: 'row' }, h('div', {}, h('p', { class: 'row__title' }, '진행 중인 경매가 있어요'), h('p', { class: 'row__meta num' }, `현재가 ${fmtWon(active.currentPrice)}`)),
            h('a', { class: 'btn', href: `#/game/${active.auctionId}`, role: 'button' }, '이어서 하기'))) : null,
        h('section', { class: 'sheet', 'aria-labelledby': 'how' },
          h('div', { class: 'sheet__head' }, h('h2', { id: 'how' }, '이렇게 깎아요')),
          h('ol', { class: 'how' },
            h('li', {}, '사고 싶은 가격(입찰가)을 정해요.'),
            h('li', {}, '할인 요청을 누를 때마다 시작가의 0.1~10%가 깎여요.'),
            h('li', {}, '현재가가 입찰가와 딱 맞으면 낙찰, 아래로 내려가면 아웃이에요.'),
            h('li', {}, '낙찰되면 정가의 10%로 살 수 있어요.'))),
        h('section', { class: 'sheet', 'aria-labelledby': 'lots' },
          h('div', { class: 'sheet__head' }, h('h2', { id: 'lots' }, '경매 상품')),
          ...list.map((a) => h('a', { class: 'lot', href: `#/game/${a.id}` },
            thumb(a.thumb, a.hue),
            h('div', {}, h('p', { class: 'lot__name' }, a.name), h('p', { class: 'lot__price num' }, `시작가 ${fmtWon(a.startPrice)}`)),
            h('span', { class: 'btn btn--ghost', 'aria-hidden': 'true' }, '도전')))));
    } catch { set(el, retryView(load)); }
  }
  void load();
  return { el, title: '경매 게임' };
}
