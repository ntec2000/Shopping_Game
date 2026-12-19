import { nickCard } from '../ui/nick.ts';
import { levelBadge } from '../market/widgets.ts';
import { api, type Coupon, type RewardSummary } from '../api/index.ts';
import { fmtNum, fmtPoint, h } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView } from './common.ts';
import { openOnPhone } from '../ui/qr.ts';
import { TALK } from '../talk/flag.ts';

/** 적립 종류 이름 (서버 Ledger::CATEGORY 와 같은 키) */
const CAT: Record<string, string> = {
  attendance: '출석', timer: '타이머', video: '영상', mini: '미니 게임', quiz: '퀴즈', auction: '경매',
  gift: '선물 상자', roulette: '룰렛', fortune: '운세', jackpot: '잭팟', etc: '기타',
};

function leaveBtn() {
  const b = h('button', { class: 'link me__leave', type: 'button' }, '탈퇴하기');
  b.addEventListener('click', () => void import('../ui/withdraw.ts').then((m) => m.openWithdraw()));
  return b;
}

export function mePage(): Page {
  const el = h('div', { class: 'me' });
  async function load() {
    el.replaceChildren(loading(3));
    try {
      const [sum, coupons] = await Promise.all([api.summary(), api.coupons().catch(() => [] as Coupon[])]);
      el.replaceChildren(nickCard(), levelBadge(), wallet(sum), byCategory(sum), couponBox(sum, coupons),
        h('nav', { class: 'sheet me__links', 'aria-label': '내 정보 메뉴' },
          TALK ? h('a', { class: 'me__link', href: '#/fortune' }, h('b', {}, '운세'), h('small', {}, '오늘의 운세와 다양한 풀이')) : null,
          TALK ? h('a', { class: 'me__link', href: '#/lotto' }, h('b', {}, '행운 번호'), h('small', {}, '번호 조합과 지난 기록 분석')) : null,
          TALK ? h('a', { class: 'me__link', href: '#/live' }, h('b', {}, '실시간 경매'), h('small', {}, '15분마다 열려요')) : null, // 통합판 아래 메뉴에서 빠진 두 화면
          TALK ? h('a', { class: 'me__link', href: '#/videos' }, h('b', {}, '영상'), h('small', {}, '보고 포인트 받기')) : null,
          h('a', { class: 'me__link', href: '#/profile' }, h('b', {}, '내 프로필'), h('small', {}, '등급·꾸미기·포인트 선물')),
          h('a', { class: 'me__link', href: '#/points' }, h('b', {}, '포인트 현황'), h('small', {}, '날짜별 그래프')),
          h('a', { class: 'me__link', href: '#/mybox' }, h('b', {}, '내 경매함'), h('small', {}, '관심 경매·낙찰 기록')),
          h('a', { class: 'me__link', href: '#/history' }, h('b', {}, '포인트 내역'), h('small', {}, '적립·사용 기록')),
          h('a', { class: 'me__link', href: '#/exchange' }, h('b', {}, '할인권 교환'), h('small', {}, '1,000P → 1,000원')),
          h('a', { class: 'me__link', href: '#/prize?tab=wallet' }, h('b', {}, '내 지갑'), h('small', {}, '경품 쿠폰 QR')),
          h('a', { class: 'me__link', href: '#/orders' }, h('b', {}, '내 주문'), h('small', {}, '매장 픽업 예약')),
          h('a', { class: 'me__link', href: '#/wallet' }, h('b', {}, '쿠폰 지갑'), h('small', {}, '바꾼 할인권 모두 보기')),
          h('a', { class: 'me__link', href: '#/inbox' }, h('b', {}, '알림함'), h('small', {}, '오늘 할 일')),
          h('a', { class: 'me__link', href: '#/perks', 'data-feature': 'perks' }, h('b', {}, '포인트 더 받기'), h('small', {}, '질문·조각·단계 보상·코드')),
          h('a', { class: 'me__link', href: '#/favorites' }, h('b', {}, '찜'), h('small', {}, '단골 매장 소식')),
          h('a', { class: 'me__link', href: '#/nearby' }, h('b', {}, '동네 매장'), h('small', {}, '지역별로 보기')),
          h('a', { class: 'me__link', href: '#/ranking' }, h('b', {}, '주간 랭킹'), h('small', {}, 'TOP 10')),
          h('a', { class: 'me__link', href: '#/invite' }, h('b', {}, '친구 초대'), h('small', {}, '서로 500P')),
          h('a', { class: 'me__link', href: '#/stamps' }, h('b', {}, '단골 스탬프'), h('small', {}, '10개면 1,000P')),
          h('a', { class: 'me__link', href: '#/badges' }, h('b', {}, '내 배지'), h('small', {}, '놀면서 모은 기록')),
          h('a', { class: 'me__link', href: '#/ad-info' }, h('b', {}, '매장 광고 안내'), h('small', {}, '사장님용 · 1P = 1원')),
          h('a', { class: 'me__link', href: '#/owner' }, h('b', {}, '사장님 화면'), h('small', {}, '광고·경품·타임세일 신청'))),
        openOnPhone(), leaveBtn());
    } catch { el.replaceChildren(retryView(load)); }
  }
  function wallet(sum: RewardSummary) {
    return h('section', { class: 'wallet me__wallet', 'aria-label': '내 포인트' },
      h('p', { class: 'wallet__label' }, '모은 포인트'),
      h('p', { class: 'wallet__amount num' }, fmtPoint(sum.points)),
      h('a', { class: 'wallet__more', href: '#/points' }, '포인트 현황 그래프 보기 ›'),
      h('p', { class: 'wallet__note' }, sum.linked ? '까까바 앱과 연결됨' : '앱·웹을 다시 열어도 포인트는 그대로 남아요'));
  }
  function byCategory(sum: RewardSummary) {
    const rows = Object.entries(sum.today.byCategory).filter(([, v]) => v.cap > 0);
    return h('section', { class: 'sheet', 'aria-labelledby': 'me-today' },
      h('div', { class: 'sheet__head' }, h('h2', { id: 'me-today' }, '오늘 모은 포인트'), h('span', { class: 'num muted' }, `${fmtNum(sum.today.earned)} / ${fmtNum(sum.today.cap)}P`)),
      h('ul', { class: 'catbars' }, ...rows.map(([k, v]) => {
        const fill = h('i', {}); fill.style.width = `${Math.min(100, (v.earned / v.cap) * 100)}%`;
        return h('li', { class: v.earned >= v.cap ? 'is-full' : undefined },
          h('span', {}, CAT[k] ?? k), h('span', { class: 'catbars__bar', 'aria-hidden': 'true' }, fill),
          h('span', { class: 'num' }, `${fmtNum(v.earned)}/${fmtNum(v.cap)}`));
      })),
      h('p', { class: 'muted' }, '종류마다 하루 한도가 있고, 모두 합쳐 하루 50,000P까지 모여요. 출석 포인트와 7일 출석 보너스는 따로예요.'));
  }
  function couponBox(sum: RewardSummary, list: Coupon[]) {
    return h('section', { class: 'sheet', 'aria-labelledby': 'me-cp' },
      h('div', { class: 'sheet__head' }, h('h2', { id: 'me-cp' }, '내 할인권'), h('a', { class: 'link', href: '#/wallet' }, '모두 보기')),
      list.length
        ? h('ul', { class: 'log ledger' }, ...list.slice(0, 5).map((c) => h('li', {},
          h('span', {}, h('b', {}, c.title), h('br', {}), h('small', { class: 'num' }, c.code)),
          h('span', { class: c.status === 'ISSUED' ? 'tag' : 'tag tag--pending' }, c.status === 'ISSUED' ? '앱으로 보냄' : '연결 대기'))))
        : h('p', { class: 'muted' }, '아직 바꾼 할인권이 없어요. 1,000P를 모을 때마다 1,000원 할인권으로 바꿀 수 있어요.'));
  }
  void load();
  return { el, title: '내 정보' };
}
