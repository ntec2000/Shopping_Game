import { api } from '../api/index.ts';
import { fmtNum, h, set } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView } from './common.ts';

/** 매장 사장님용 광고 안내 (1P = 1원, 계좌 입금 → 운영자가 입금 확인 → 광고 포인트 적립). 이 화면에서 돈을 받거나 개인정보를 받지 않는다. */
export function adInfoPage(): Page {
  const el = h('div', {});
  async function load() {
    set(el, loading(2));
    try {
      const i = await api.adPointsInfo();
      set(el,
        h('section', { class: 'ft-today ai-hero' }, h('h2', {}, '우리 가게를 게임 속에 알리세요'),
          h('p', {}, '까까바톡 게임쇼핑 게임 화면에 매장 홍보 카드가 떠요. 룰렛·상품 맞추기·광고 팝업에 우리 가게가 나와요.')),
        h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '광고 포인트')),
          h('ul', { class: 'ai-price' },
            h('li', {}, h('b', { class: 'num' }, `1P = ${i.pointWon}원`), h('small', {}, '광고 포인트 값')),
            h('li', {}, h('b', { class: 'num' }, `하루 ${fmtNum(i.dailyPrice)}P`), h('small', {}, '홍보 하루 값')),
            h('li', {}, h('b', { class: 'num' }, `${fmtNum(i.minOrder)}원부터`), h('small', {}, '1,000원 단위'))),
          h('ol', { class: 'lk__steps' },
            h('li', {}, '아래 연락처로 매장 이름과 원하는 금액을 알려 주세요.'),
            h('li', {}, '안내받은 계좌로 입금해 주세요. 입금자 이름을 꼭 알려 주세요.'),
            h('li', {}, `${i.company}가 통장 입금을 확인하면 광고 포인트가 쌓여요.`),
            h('li', {}, '원하는 날만큼 포인트를 써서 홍보가 시작돼요.'))),
        h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '입금 계좌와 문의')),
          h('p', {}, i.bank ? h('b', {}, i.bank) : h('span', { class: 'muted' }, '입금 계좌는 준비 중이에요. 먼저 문의해 주세요.')),
          i.contact ? h('p', {}, '문의: ', h('b', {}, i.contact)) : h('p', { class: 'muted' }, '문의처는 곧 안내할게요.')),
        h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '광고 문구 준비하기')),
          h('p', { class: 'muted' }, '매장의 상품, 이용 조건과 기간을 간결하게 알려 주세요.'),
          h('a', { class: 'btn btn--line btn--block', href: '#/owner' }, '매장 광고 신청 화면 보기')),
        h('p', { class: 'notice' }, `광고 포인트는 게임 회원 포인트와 따로 쌓이고, 현금으로 바꾸거나 다른 사람에게 줄 수 없어요. 이 화면에서는 결제나 개인정보를 받지 않아요. 환불·세금계산서는 ${i.company}에 문의해 주세요.`));
    } catch { set(el, retryView(load)); }
  }
  void load();
  return { el, title: '매장 광고 안내' };
}
