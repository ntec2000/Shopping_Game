import { auctionHub, auctionToday, loungeFour } from './tops-talk.ts';
import { TALK } from '../talk/flag.ts';
import { api } from '../api/index.ts';
import { fmtWon, h, set } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { auctionArt, exTag, isPremium, loading, participantsLine, retryView } from './common.ts';
import { auctionTabs } from './bid.ts';
import { gameShelf } from './lounge.ts';

export function gameListPage(): Page {
  const body = h('div', {}), el = TALK ? h('div', {}, auctionHub('game'), body, loungeFour(), gameShelf()) : h('div', {}, gameShelf(), body); // 게임 줄은 경매를 못 불러와도 보인다
  async function load() {
    set(body, loading(4));
    try {
      const [list, active] = await Promise.all([api.auctions(), api.activeRound()]);
      set(body, 
        TALK ? null : auctionTabs('solo'),
        h('p', { class: 'notice' }, '시험용 경매 게임이에요. 표시된 상품과 가격은 예시이며 실제 구매나 배송은 이루어지지 않아요.'),
        TALK && list.length ? auctionToday(list, active) : active ? h('section', { class: 'mybid', 'aria-label': '내 입찰 상태' },
          h('p', { class: 'mybid__kicker' }, '내 경매 진행 중'),
          h('p', { class: 'mybid__label' }, '현재 최저가'),
          h('p', { class: 'mybid__now num' }, fmtWon(active.currentPrice), exTag('예시 가격')),
          h('p', { class: 'mybid__meta num' }, `내 입찰가 ${fmtWon(active.bidPrice)} · ${active.requestCount}번 깎음`),
          h('a', { class: 'btn btn--block', href: `#/game/${active.auctionId}`, role: 'button' }, '이어서 깎기')) : null,
        ...((lots: HTMLElement, how: HTMLElement) => TALK ? [how, lots] : [lots, how])(
        h('section', { class: 'sheet', 'aria-labelledby': 'lots' },
          h('div', { class: 'sheet__head' }, h('h2', { id: 'lots' }, TALK ? '경매 상품 모두 보기' : '오늘의 경매'), h('span', { class: 'muted' }, '매일 바뀌어요', exTag('예시 가격'))),
          h('div', { class: 'auc' }, ...list.map((a, i) => h('a', { class: `auc__card${isPremium(a) ? ' is-premium' : ''}`, href: `#/game/${a.id}`, style: `--i:${i}` },
            auctionArt(a),
            isPremium(a) ? h('span', { class: 'auc__badge' }, '고가') : null,
            h('p', { class: 'auc__cat' }, a.category),
            h('p', { class: 'auc__name' }, a.name),
            h('p', { class: 'auc__price num' }, fmtWon(a.startPrice)),
            participantsLine(a))))),
        h('section', { class: 'sheet', 'aria-labelledby': 'how' },
          h('div', { class: 'sheet__head' }, h('h2', { id: 'how' }, '이렇게 깎아요')),
          h('ol', { class: 'how' },
            h('li', {}, '사고 싶은 가격(입찰가)을 정해요.'),
            h('li', {}, '할인 요청을 누를 때마다 시작가의 0.1~10%가 깎여요.'),
            h('li', {}, '현재가가 입찰가와 딱 맞으면 낙찰, 아래로 내려가면 아웃이에요.'),
            h('li', {}, '낙찰 결과를 확인해요. 시험용 게임으로 실제 구매는 이루어지지 않아요.')))),
        h('p', { class: 'notice' }, '경매 상품은 게임용 예시예요. 실제 브랜드·판매 상품이 아니며 그림은 일러스트예요. 참여자 수는 실제로 입찰한 회원 수예요.'), TALK ? auctionTabs('solo') : null);
    } catch { set(body, retryView(load)); }
  }
  void load();
  return { el, title: '경매 게임' };
}
