import { shownNum } from '../ui/shown.ts';
import { nickCard } from '../ui/nick.ts';
import { rankCard } from '../ui/promotion.ts';
import { api, type Coupon, type RewardSummary } from '../api/index.ts';
import { acts, fmtNum, fmtPoint, h, raw, toast, tr } from '../ui/dom.ts';
import { fold } from '../ui/fold.ts';
import { adTop } from '../ui/ads.ts';
import { featureOn, loadFeatures, routeOn, talkOnly } from '../ui/features.ts';
import { installed, openInstall } from '../ui/install.ts';
import { art } from '../ui/art.ts';
import { menuIcon } from '../ui/menu-icon.ts';
import { icBag, icBell, icGear, icGift, icPlay, icQrCode, icSearch, icSlip, icStore, icUser } from '../ui/icons.ts';
import '../talk/settings.css';
import type { Page } from '../ui/shell.ts';
import { loading, retryView } from './common.ts';
import { openOnPhone } from '../ui/qr.ts';
import { TALK } from '../talk/flag.ts';
import { lucide, type LucideName } from '../ui/lucide.ts';
import { liveChips } from '../ui/livebar.ts';
import { strip } from './home-top.ts';
import { avatar, client } from '../talk/session.ts';
import { mySummary, town } from '../talk/shop-list.ts';

/** 적립 종류 이름 (서버 Ledger::CATEGORY 와 같은 키) */
const CAT: Record<string, string> = {activity: '활동', 
  attendance: '출석', timer: '타이머', video: '영상', mini: '미니 게임', quiz: '퀴즈', auction: '경매',
  gift: '선물 상자', roulette: '룰렛', fortune: '운세', jackpot: '상품 맞추기', goals: '목표 모으기', farm: '텃밭', mission: '미션', invite: '친구 초대',
  stamp: '스탬프', health: '건강', perk: '포인트 더 받기', code: '쿠폰 코드', cashback: '구매 적립', lounge: '게임 라운지', etc: '기타',
};

function leaveBtn() {
  const b = (icon: LucideName, label: string, run: (m: typeof import('../ui/withdraw.ts')) => void) => h('button', { class: 'me__leave', type: 'button', onclick: () => void import('../ui/withdraw.ts').then(run) }, lucide(icon), label);
  return h('div', { class: 'me__foot' }, b('log-out', '로그아웃', (m) => m.openLogout()), b('user-x', '탈퇴하기', (m) => m.openWithdraw()));
}

/** 서버가 셈한 요약 (docs/API-DESIGN.md) */
interface Home { savedMonth: number; openOrders: number; giftsWaiting: number }
export function mePage(): Page {
  const el = h('div', { class: 'me' }), widgets = h('div', {}); if (TALK) void import('../ui/widgets.ts').then((m) => widgets.append(m.widgetBoard('me')), () => {});
  async function load() {
    if (talkOnly()) { el.replaceChildren(quick(), grid(), links(), openOnPhone(), leaveBtn()); return; } // 쇼핑 서버의 포인트를 기다리지 않는다
    const c = TALK && client; el.replaceChildren(...(c ? mine(null, []) : [loading(3)]));
    try {
      const [sum, coupons, home] = await Promise.all([api.summary(), api.coupons().catch(() => [] as Coupon[]), TALK ? loadFeatures().then(() => featureOn('mehome') ? api.raw<Home>('GET', '/v1/me/home') : null).catch(() => null) : null]);
      el.replaceChildren(...(TALK ? [...mine(sum, coupons, home).flatMap((x, i) => i ? [x] : [x, rankCard(), widgets]), quick(), band(sum), grid(), liveChips(), adTop(2), strip(), nickCard()] : [nickCard(), rankCard(), wallet(sum)]),
        links(), byCategory(sum), TALK && client && routeOn('#/shops') ? '' : couponBox(sum, coupons),
        openOnPhone(), leaveBtn());
    } catch { el.replaceChildren(...(c ? [...mine(null, []), quick(), grid(), links(), retryView(load), openOnPhone(), leaveBtn()] : [retryView(load)])); }
  }
  /** 시안의 마이 차례: 프로필, 리워드·교환, 사장님 모드, 단골가게·보유 쿠폰·이번 달 절약, 내 쿠폰, 설정 요약 */
  const mine = (sum: RewardSummary | null, coupons: Coupon[], home: Home | null = null): HTMLElement[] => {
    const c = client; if (!c || !routeOn('#/shops')) return []; const x = mySummary(c), go = (href: string, v: string, k: string) => h('a', { href }, h('b', { class: 'num' }, v), h('span', {}, k));
    const owner = h('input', { type: 'checkbox', role: 'switch', checked: false, onchange: () => { location.hash = '#/shop-center'; } }), row = (href: string, ic: () => SVGElement, k: string, w: string, v: string | Node) => h('a', { class: 'd-row', href }, ic(), h('span', {}, h('b', {}, k), h('small', {}, w)), h('strong', {}, v));
    return [h('button', { class: 'd-sheet d-me', type: 'button', onclick: () => { location.hash = '#/story/me'; } }, avatar(c.me.name, c.me.avatar, c.session.userId), h('span', {}, h('b', {}, raw(c.me.name)), h('small', {}, town() ? raw(`${town()} · `) : null, '까까바 멤버'))),
      h('button', { class: 'd-sheet d-row d-avatar', type: 'button', onclick: () => void import('../talk/profile-home.ts').then((p) => p.makeSheet(c)) }, icUser(), h('span', {}, h('b', {}, '아바타 만들기'), h('small', {}, '얼굴 보정, 사진 꾸미기, 캐릭터'))),
      h('div', { class: 'd-sheet d-rows' }, h('a', { class: 'd-row', href: '#/perks' }, icGift(), h('span', {}, h('b', {}, '리워드·교환'), h('small', { class: 'num' }, sum ? sum.coupons ? `포인트 ${fmtPoint(sum.points)} · 게임 아이템 할인권 ${fmtNum(sum.coupons)}장` : `내 포인트 ${fmtPoint(sum.points)}` : '포인트 모으고 보내기')), h('i', { class: 'go', 'aria-hidden': 'true' })), h('a', { class: 'd-row', href: '#/gifts' }, icBag(), h('span', {}, h('b', {}, '보낸·받은 선물함'), h('small', {}, home?.giftsWaiting ? `기다리는 선물이 ${home.giftsWaiting}개 있어요` : '친구가 보낸 선물과 내가 보낸 선물')), h('i', { class: 'go', 'aria-hidden': 'true' }))),
      h('label', { class: 'd-sheet set-flip' }, h('span', {}, h('b', {}, '사장님(제휴점) 모드'), h('small', {}, x.owner ? '켜면 판매자센터가 열려요. 오늘의 타임특가를 직접 톡으로 보내요.' : '켜면 내 가게를 열고 오늘의 타임특가를 직접 톡으로 보낼 수 있어요.')), owner),
      h('nav', { class: 'd-kpi d-kpi--4', 'aria-label': '내 요약' }, go('#/history', sum ? fmtNum(sum.points) : '…', '포인트'), go('#/wallet', sum ? fmtNum(coupons.length) : '…', '보유 쿠폰'), go('#/shops', fmtNum(x.fans), '단골가게'), go('#/bookings', fmtNum(Math.max(x.saved, home?.savedMonth ?? 0)), '이번 달 절약')), ...(sum ? [couponBox(sum, coupons)] : []),
      h('section', { class: 'd-sheet d-rows' }, h('h2', {}, '앱 설정 요약'), row('#/theme', icGear, '테마와 색', '어두운 화면, 색과 모양 바꾸기', '고르기'), row('#/settings', icBell, '알림', '새 메시지, 특가, 주문 알림', 'Notification' in window && Notification.permission === 'granted' ? '받는 중' : '꺼짐'), row('#/my-info', icUser, '전화번호 보호', '가게와 다른 회원에게 보이지 않아요', '켜짐'), row('#/fraud', icUser, '내 신고', '사기 신고 진행 상태와 해명', ''), row('#/shops', icStore, '위치', '동네 특가 기준', town() ? raw(town()) : '고르기'), row('#/pay', icSlip, '결제수단', '결제사와 계약한 뒤 열려요', '준비 중'), row('#/interests', icPlay, '맞춤 광고', '관심사와 광고 받기', '고르기'))];
  };
  const quick = () => h('section', { class: 'sheet inv-quick' }, acts(installed() ? null : h('button', { class: 'btn btn--block', type: 'button', onclick: () => void openInstall() }, '바탕화면에 아이콘 만들기'), h('a', { class: 'btn btn--ghost btn--block', href: '#/join' }, '초대 코드 넣기'), h('a', { class: 'btn btn--ghost btn--block', href: '#/help' }, '불편한 점 알리기')));
  /** 톡 앱: 포인트 띠와 아이콘 10개 */
  function band(sum: RewardSummary) {
    return h('section', { class: 'k-wallet', 'aria-label': '내 포인트' }, h('a', { class: 'k-wallet__p', href: '#/points' }, h('span', {}, '까까 포인트'), h('b', { class: 'num' }, fmtPoint(sum.points))),
      h('nav', { 'aria-label': '포인트 바로가기' }, h('a', { href: '#/exchange' }, '까까바 앱으로'), h('a', { href: '#/profile' }, '선물'), h('a', { href: '#/history' }, '내역')));
  }
  const TOP: [string, string, string][] = [['#/calendar', '📅', '달력'], ['#/clock', '⏰', '시계·알람'], ['#/anniv', '🎉', '기념일'], ['#/orders', '🧾', '내 주문'], ['#/favorites', '❤️', '찜'], ['#/missions', '📋', '미션'], ['#/perks', '💰', '더 받기'],
    ['#/fortune', '🔮', '운세'], ['#/trivia', '❓', '퀴즈'], ['#/invite', '🤝', '친구 초대'], ['#/menu', 'all', '전체 메뉴']];
  const grid = () => h('nav', { class: 'k-grid', 'aria-label': '자주 쓰는 메뉴' }, ...TOP.map(([href, em, name]) => h('a', { href }, em === 'all' ? art('all', 36) : menuIcon(em, 26), h('span', {}, name))));
  type Link = [href: string, name: string, note: string, feature?: string];
  /** 메뉴는 쓰는 목적대로 묶는다 */
  function links() {
    const groups: [string, (Link | null)[]][] = [
      ['내 계정', [TALK ? ['#/my-info', '개인정보와 약관', '사진·연락처·주소·동의'] : null, TALK ? ['#/notices', '까까바톡 소식', '업데이트와 공지'] : null, TALK ? ['#/guide', '이용 가이드', '화면마다 쓰는 법을 그림으로'] : null, TALK ? ['#/help', '운영자에게 도움 요청', '주문 문제·이의 신청'] : null, ['#/profile', '내 프로필', '등급·꾸미기·포인트 선물'], ['#/inbox', '알림함', '오늘 할 일'], ['#/invite', '친구 초대', '서로 500P']]],
      ['포인트·할인권', [['#/my-rank', '계급과 포인트', '진급 보상과 활동별 포인트'], ['#/points', '포인트 현황', '날짜별 그래프'], ['#/history', '포인트 내역', '적립·사용 기록'], ['#/perks', '포인트 더 받기', '질문·조각·단계 보상·코드', 'perks'], TALK ? ['#/video-ads', '영상 광고 보기', '까까바 공식 영상 보기'] : null,
        TALK ? ['#/exchange', '까까바 앱으로 보내기', '모은 포인트 전달'] : ['#/exchange', '포인트 교환', '게임 아이템 받기'], ['#/wallet', '쿠폰 지갑', '바꾼 할인권 모두 보기'], ['#/prize?tab=wallet', '내 지갑', '경품 쿠폰 QR']]],
      ...(TALK ? [['일과 모임', [['#/ai', 'AI 비서', '묻기·다듬기·번역·요약'], ['#/memo', '회의·녹음 정리', '받아 적기, 핵심 정리, 파일 저장'], ['#/membership', '월정액 회원', '낙찰 할인과 회원 할인권'], ['#/pay', '결제 내역', '월정액과 환불'], ['#/interests', '내 관심사', '맞춤 소식과 광고 정하기'], ['#/shops?do=ask', '일 맡기기', '청소·수리·과외 견적 받기'], ['#/work?do=clock', '출퇴근 기록', '출근·퇴근과 한 달 근무표'], ['#/work', '업무 공간', '할 일·결재·출퇴근·회의실'], ['#/club', '커뮤니티', '모임과 게시판'], ['#/shorts', '짧은 영상', '친구와 모임의 1분 영상']]],
        ['내 기록과 도구', [['#/namecards', '명함', '찍어서 모으고 QR로 건네기'], ['#/ledger', '가계부', '영수증과 한 달 예산'], ['#/pets', '반려동물', '몸무게·산책·예방접종'], ['#/garden', '습관 정원', '지킨 날만큼 자라는 화분'], ['#/plants', '식물 일지', '물 주는 날과 자란 사진'], ['#/diary', '하루 기록', '기분과 한 줄 일기'], ['#/interpret', '통역 대화', '번갈아 말하면 옮겨 줘요'], ['#/music', '음악', '쉴 때와 집중할 때'], ['#/simple', '쉬운 화면', '큰 글자와 도움 부르기']]],
        ['선물·꾸미기', [['#/gifts', '선물함', '받은 포인트와 할인권'], ['#/emoticons', '이모티콘 샵', '포인트로 받기'], ['#/donate', '기부와 응원', '회사가 대신 기부해요'], ['#/ticker', '흐르는 소식 고르기', '뉴스·날씨·행사']]]] as [string, Link[]][] : []),
      ['쇼핑·경매', [['#/orders', '내 주문', '매장 픽업 예약'], ['#/favorites', '찜', '단골 매장 소식'], ['#/nearby', '동네 매장', '지역별로 보기'], ['#/stamps', '단골 스탬프', `${shownNum('rules.stampGoal', 10)}개면 ${shownNum('rules.stampPoints', 1000)}P`],
        TALK ? ['#/live', '실시간 경매', '15분마다 열려요'] : null, ['#/deals', '가격 제안과 견적', '즉시 구매·역경매'], ['#/mybox', '내 경매함', '관심 경매·낙찰 기록']]],
      ['재미', [TALK ? ['#/fortune', '운세', '오늘의 운세와 다양한 풀이'] : null, TALK ? ['#/lotto', '행운 번호', '번호 조합과 지난 기록 분석'] : null, ['#/ranking', '주간 랭킹', 'TOP 10'], ['#/badges', '내 배지', '놀면서 모은 기록']]],
      ['사장님', [['#/owner', '사장님 화면', '광고·경품·타임세일 신청'], ['#/ad-info', '매장 광고 안내', '사장님용 · 1P = 1원']]],
    ];
    return h('nav', { class: 'me__links', 'aria-label': '내 정보 메뉴' }, ...groups.map(([title, list]) => h('section', {}, fold(h('h2', {}, title), raw(list.filter((x) => x !== null && routeOn(x[0])).slice(0, 3).map((x) => tr(x![1])).join(', ')),
      list.filter((x) => x !== null).map(([href, name, note, feature]) => h('a', { class: 'me__link', href, 'data-feature': feature }, h('b', {}, name), h('small', {}, note))), { id: `me:${title}` }))));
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
      h('details', {}, h('summary', {}, '종류별로 보기'), h('ul', { class: 'catbars' }, ...rows.map(([k, v]) => {
        const fill = h('i', {}); fill.style.width = `${Math.min(100, (v.earned / v.cap) * 100)}%`;
        return h('li', { class: v.earned >= v.cap ? 'is-full' : undefined },
          h('span', {}, CAT[k] ?? k), h('span', { class: 'catbars__bar', 'aria-hidden': 'true' }, fill),
          h('span', { class: 'num' }, `${fmtNum(v.earned)}/${fmtNum(v.cap)}`));
      }))),
      h('p', { class: 'muted' }, `종류마다 하루 한도가 있고, 모두 합쳐 하루 ${shownNum('daily.total', 50000)}P까지 모여요. 출석 포인트와 7일 출석 보너스는 따로예요.`));
  }
  function couponBox(sum: RewardSummary, list: Coupon[]) {
    return h('section', { class: 'sheet', 'aria-labelledby': 'me-cp' },
      h('div', { class: 'sheet__head' }, h('h2', { id: 'me-cp' }, '내 할인권'), h('a', { class: 'link', href: '#/wallet' }, '모두 보기')),
      list.length
        ? h('ul', { class: 'log ledger' }, ...list.slice(0, 5).map((c) => h('li', {},
          h('span', {}, h('b', {}, c.title), h('br', {}), h('small', { class: 'num' }, c.code)),
          h('span', { class: c.status === 'ISSUED' ? 'tag' : 'tag tag--pending' }, c.status === 'ISSUED' ? '앱으로 보냄' : '연결 대기'))))
        : h('p', { class: 'muted cp-none' }, '아직 바꾼 할인권이 없어요.'));
  }
  void load();
  if (!TALK) return { el, title: '내 정보' };
  const code = () => void import('./talk.ts').then((x) => x.openMyCode()).catch(() => toast('QR을 열지 못했어요. 다시 눌러 주세요.', 'err'));
  return { el, title: '마이페이지', tools: [ // 포인트는 이 화면의 '리워드·교환' 줄에 있어 머리줄에서는 뺀다(좁은 휴대폰에서 제목이 사라지지 않게)
    h('a', { class: 'icon-btn', href: '#/menu', 'aria-label': '전체 메뉴에서 찾기' }, icSearch()), h('button', { class: 'icon-btn', type: 'button', 'aria-label': '내 친구 추가 QR', onclick: code }, icQrCode())] };
}
