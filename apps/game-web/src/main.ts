import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import { startPinch } from './ui/pinch.ts';
import './styles.css';
import './theme.css';
import './v13.css';
import { fillHead, relabel, renderShell, type Page } from './ui/shell.ts';
import { homePage } from './pages/home.ts';
import { loading, retryView } from './pages/common.ts';
import { startLiveReminders } from './ui/live-remind.ts';
import { startBidReminders } from './ui/bid-remind.ts';
import { startStoreAds } from './ui/storeads.ts';
import type { EasyKind } from './api/index.ts';
import { featureOn, loadFeatures, routeOn, talkOnly } from './ui/features.ts';
import { h, prefersReducedMotion, toast, tr } from './ui/dom.ts';
import { adCheckDue, CONSENT, gate, heldInvite, holdAdd, holdInvite, inviteIn, markNamed, named, stageOf, TERMS_V, type Stage, refIn, holdRef, heldRef, joinRef, markJoinRef } from './ui/access-gate.ts';
import { startPwa } from './ui/pwa.ts';
import { startBack } from './ui/back.ts';
import { startFull } from './ui/fullscreen.ts';
import { inApp } from './ui/app-shell.ts';
import { offerSetup } from './ui/install.ts';
import { TALK } from './talk/flag.ts';
import './ui/easy.ts';
import { noteRecent } from './menu/recent.ts';
import './menu.css';
import './design.css';
import './v15.css';
import './system.css';
import './alive.css';
import './scene.css';
import './bg.css';
import { startBg } from './ui/bg.ts';
import './nav.css';
import './touch-fx.css';
import { fileKit } from './ui/filekit.ts';
fileKit();
try { const css = localStorage.getItem('kkb-css'); if (css) document.documentElement.style.cssText = css; } catch { /* 기본색 */ } // 고른 테마를 첫 화면부터(own-data.ts useTheme이 저장한다)

/**
 * 화면 나눠 불러오기: 홈·영상(전체 화면)만 첫 파일에 넣고, 나머지 화면은 들어갈 때 불러온다.
 * 불러오는 동안은 뼈대(skeleton)를 보여 주고, 실패하면 "다시 시도".
 */
if (TALK) { document.documentElement.classList.add('kd'); startBg(); }
function lazy(title: string, load: () => Promise<Page>): Page {
  const el = h('div', {}, loading(2));
  let inner: Page | null = null, gone = false;
  const run = () => load().then((p) => {
    if (gone) { p.dispose?.(); return; }
    inner = p; el.replaceChildren(p.el); if (TALK) fillHead(p);
    const t = document.querySelector('.topbar__title');
    if (t && p.title && p.title !== title) t.textContent = tr(p.title);
  }).catch(() => el.replaceChildren(retryView(() => { el.replaceChildren(loading(2)); void run(); })));
  void run();
  return { el, get title() { return inner?.title ?? title; }, get tools() { return inner?.tools; }, get lead() { return inner?.lead; }, swap: (x) => !!inner?.swap?.(x), dispose: () => { gone = true; inner?.dispose?.(); } }; // 화면이 먼저 불려도 위쪽 줄이 화면의 단추(친구 추가 등)를 쓰게
}
const P = {
  gamePlay: (id: string) => lazy('경매 게임', () => import('./pages/game-play.ts').then((m) => m.gamePlayPage(id))),
  store: (id: string) => lazy('매장', () => import('./pages/play.ts').then((m) => m.storePage(id))),
};
const root = document.getElementById('app')!;
let current: Page | null = null;
const wide = matchMedia('(min-width: 1024px)'); // PC에서는 톡 목록과 대화방을 나란히

function resolve(hash: string): [string, Page] {
  const [route, query = ''] = (hash || '#/').split('?');
  const store = /^[\w-]{1,40}$/.test(new URLSearchParams(query).get('store') ?? '') ? new URLSearchParams(query).get('store') : null;
  const m = /^#\/game\/([\w-]{1,64})$/.exec(route!);
  if (m) return [route!, P.gamePlay(m[1]!)];
  const st = /^#\/store\/([\w-]{1,40})$/.exec(route!);
  if (st) return [route!, P.store(st[1]!)];
  const tv = /^#\/trivia\/([a-z0-9]{2,20})$/.exec(route!); // english2·math3 같은 숫자 든 분야도
  if (tv) return [route!, lazy('상식 퀴즈', () => import('./pages/trivia.ts').then((x) => x.triviaPlayPage(tv[1]!)))];
  const cn = /^#\/cards\/([a-z]{1,20})$/.exec(route!);
  if (cn) return [route!, lazy('카드 뉴스', () => import('./pages/cards.ts').then((x) => x.cardsPage(cn[1])))];
  const fm = /^#\/fortune\/(saju|tojeong|match|name|iching|star|tarot|dream|birth)$/.exec(route!);
  const ty = /^#\/type16\/([EI][SN][TF][JP])$/.exec(route!);
  if (ty) return [route!, lazy('16가지 성격 유형', () => import('./pages/type16.ts').then((x) => x.type16Page(ty[1]!)))];
  if (fm) return [route!, lazy('운세', () => import('./pages/fortune-more.ts').then((x) => x.fortuneSubPage(fm[1]!)))];
  const gx = /^#\/g\/([a-z0-9]+)$/.exec(route!);
  if (gx) return [route!, lazy('게임', () => import('./pages/lounge.ts').then((x) => x.gamePage(gx[1]!)))];
  const am = /^#\/arcade\/([a-z0-9]+)$/.exec(route!);
  if (am) return [route!, lazy('무료 게임', () => import('./pages/arcade.ts').then((x) => x.arcadePlayPage(am[1]!)))];
  const ez = /^#\/easy\/(hilo|cheapest|whichstore|budget|flash)$/.exec(route!);
  if (ez) return [route!, lazy('1분 게임', () => import('./pages/quiz.ts').then((x) => x.quizPage(ez[1] as EasyKind)))];
  if (TALK) { // 까까바톡: 켠 빌드에서만 열린다
    const community = /^#\/(club|board|story|market-talk)(?:\/([^/]+))?(?:\/([^/]+))?$/.exec(route!);
    if (community) {
      let id = '', event = '';
      try { id = decodeURIComponent(community[2] ?? ''); event = decodeURIComponent(community[3] ?? ''); } catch { return [route!, offPage()]; }
      const attend = community[1] === 'club' && /^att\.\d{4}\.[\w.-]{1,120}$/.test(event) ? event : ''; if (attend) event = ''; // 출석 QR
      if ((id && !(community[1] === 'story' && /^(me|@[^\s/#?:]{1,200}:[^\s/#?]{1,200})$/.test(id)) && !/^![^\s/#?:]{1,200}(:[^\s/#?]{1,200})?$/.test(id)) || (event && !/^\$[^\s/#?]{1,511}$/.test(event))) return [route!, offPage()];
      if (community[1] === 'club' && !event) return [route!, lazy('커뮤니티', () => import('./pages/club.ts').then((x) => x.clubPage(id || undefined, attend || undefined)))];
      if (community[1] === 'board' && id) return [route!, lazy('게시판', () => import('./pages/board.ts').then((x) => x.boardPage(id, event || undefined)))];
      if (community[1] === 'story' && (!event || id)) return [route!, lazy('마이 스토리', () => import('./pages/story.ts').then((x) => x.storyPage(id || undefined, event || undefined)))];
      if (community[1] === 'market-talk' && !event) return [route!, lazy('동네 장터', () => import('./pages/market-talk.ts').then((x) => x.marketTalkPage(id)))];
      return [route!, offPage()];
    }
    const sh = /^#\/shops(?:\/([\w%.~!'()*-]+))?$/.exec(route!);
    if (sh) { let id = ''; try { id = decodeURIComponent(sh[1] ?? ''); } catch { return [route!, offPage()]; } return [route!, id && !/^![^\s/#?:]{1,200}(:[^\s/#?]{1,200})?$/.test(id) ? offPage() : lazy('가게 톡', () => import('./pages/shops.ts').then((x) => x.shopsPage(id, query === 'do=ask')))]; }
    if (route === '#/parcels') return [route, lazy('택배 보관함', () => import('./pages/parcels.ts').then((x) => x.parcelsPage()))];
    if (route === '#/travel') return [route, lazy('여행 계획', () => import('./pages/travel.ts').then((x) => x.travelPage()))];
    if (route === '#/shop-center') return [route, lazy('판매자센터', () => import('./pages/shop-center.ts').then((x) => x.shopCenterPage()))];
    if (route === '#/bookings') return [route, lazy('견적·예약', () => import('./pages/shops.ts').then((x) => x.bookingsPage()))];
    const own = /^#\/(namecards|ledger|pets)$/.exec(route!)?.[1];
    if (own) return [route!, lazy('내 기록', () => import('./pages/own.ts').then((x) => own === 'pets' ? x.petsPage() : own === 'ledger' ? x.ledgerPage() : x.namecardsPage()))];
    if (route === '#/garden' || route === '#/tools/habits') return ['#/garden', lazy('습관 정원', () => import('./pages/garden.ts').then((x) => x.gardenPage()))];
    if (route === '#/plants' || route === '#/diary') return [route, lazy('내 기록', () => import('./pages/nature-log.ts').then((x) => route === '#/plants' ? x.plantsPage() : x.diaryPage()))];
    if (route === '#/manito') return [route, lazy('마니또', () => import('./pages/manito.ts').then((x) => x.manitoPage()))];
    if (route === '#/buddy') return [route, lazy('펫 키우기', () => import('./pages/pet.ts').then((x) => x.petPage()))];
    if (route === '#/simple') return [route, lazy('쉬운 화면', () => import('./pages/simple.ts').then((x) => x.simplePage()))];
    if (route === '#/shorts') return [route, { ...lazy('짧은 영상', () => import('./pages/videos.ts').then((x) => x.videosPage('', false, 'friend'))), immersive: true }];
    if (route === '#/music') return [route, lazy('음악', () => import('./pages/music.ts').then((x) => x.musicPage()))];
    if (route === '#/interpret') return [route, lazy('통역 대화', () => import('./pages/interpret.ts').then((x) => x.interpretPage()))];
    if (route === '#/memo') return [route, lazy('회의·녹음 정리', () => import('./pages/memo.ts').then((x) => x.memoPage()))];
    if (route === '#/pay') { const q = new URLSearchParams(query); return [route, lazy('결제', () => import('./pages/pay.ts').then((x) => x.payPage(q.get('o') ?? '', q.get('t') ?? '')))]; }
    if (route === '#/insight') { const q = new URLSearchParams(query); return [`${route}?${query}`, lazy('통계', () => import('./pages/insight.ts').then((x) => x.insightPage(q.get('k') ?? '', q.get('s') ?? '', q.get('t') ?? '')))]; }
    if (route === '#/membership') return [route, lazy('월정액 회원', () => import('./pages/membership.ts').then((x) => x.membershipPage()))];
    if (route === '#/ai') return [route, lazy('AI 비서', () => import('./pages/ai.ts').then((x) => x.aiPage()))];
    const wk = /^#\/work(?:\/([\w%.~!'()*-]+)(?:\/in\/([A-HJ-NP-Z2-9]{8}))?)?$/.exec(route!);
    if (wk) { let id = ''; try { id = decodeURIComponent(wk[1] ?? ''); } catch { return [route!, offPage()]; } return [route!, lazy('업무', () => import('./pages/work.ts').then((x) => x.workPage(id || undefined, wk[2] || query === 'do=clock' ? 'clock' : '', wk[2])))]; }
    const rm = /^#\/talk\/r\/([\w%.~!'()*-]+)$/.exec(route!);
    if (wide.matches && (rm || route === '#/talk')) return ['#/talk', lazy('채팅', () => import('./talk/duo.ts').then((x) => x.duoPage(x.duoRoom(route!) ?? '')))];
    if (rm) return [route!, { ...lazy('채팅', () => import('./pages/talk-room.ts').then((x) => x.roomPage(decodeURIComponent(rm[1]!)))), immersive: true }];
    if (route === '#/talk') return [route, lazy('채팅', () => import('./pages/talk.ts').then((x) => x.talkListPage()))];
    if (route === '#/pc-login') { const code = (new URLSearchParams(query).get('c') ?? '').slice(0, 200); return [route, lazy('PC 로그인', () => import('./talk/pc-login.ts').then((x) => x.pcLoginPage(code)))]; }
    const tl = /^#\/tools(?:\/([a-z]+))?$/.exec(route!); if (tl) return [route!, lazy('생활 도구', () => import('./pages/tools.ts').then((x) => x.toolsPage(tl[1])))];
    if (route === '#/calendar') return [route, lazy('달력', () => import('./pages/calendar.ts').then((x) => x.calendarPage()))];
    if (route === '#/calc') return [route, lazy('계산기', () => import('./pages/calc.ts').then((x) => x.calcPage()))];
    if (TALK && route === '#/weather') return [route, lazy('날씨', () => import('./pages/weather.ts').then((x) => x.weatherPage()))];
    if (route === '#/clock') return [route, lazy('시계', () => import('./pages/clock.ts').then((x) => x.clockPage()))];
    if (TALK && /^#\/emoticons(\/[a-z-]{4,33})?$/.test(route)) return [route, lazy('이모티콘 샵', () => import('./pages/emoticons.ts').then((x) => x.emoticonsPage(route.slice(12))))];
    if (TALK && route === '#/gift-shop') return [`${route}?${query}`, lazy('선물 가게', () => import('./pages/gift-shop.ts').then((x) => x.giftShopPage(new URLSearchParams(query).get('t') ?? '')))];
    if (route === '#/gifts') return [route, lazy('선물함', () => import('./pages/gifts.ts').then((x) => x.giftsPage()))];
    if (route === '#/settings') return [route, lazy('앱 설정', () => import('./pages/settings.ts').then((x) => x.settingsPage()))];
    if (route === '#/security') return [route, lazy('보안 점검', () => import('./pages/security.ts').then((x) => x.securityPage()))];
    if (TALK && route === '#/photos') return [route, lazy('사진첩', () => import('./pages/photos.ts').then((x) => x.photosPage(new URLSearchParams(query).get('a') ?? '')))];
    if (TALK && route === '#/onair') return [route, lazy('라이브', () => import('./pages/onair.ts').then((x) => x.onairPage(new URLSearchParams(query).get('room') ?? '')))];
    if (TALK && route === '#/about') return [route, lazy('앱 정보', () => import('./pages/about.ts').then((x) => x.aboutPage()))];
    if (TALK && route === '#/notices') return [route, lazy('소식', () => import('./pages/notices.ts').then((x) => x.noticesPage()))];
    if (route === '#/guide') { void import('./ui/guide.ts').then((x) => x.openAllGuides()); history.replaceState(null, '', '#/me'); return resolve('#/me'); }
    if (TALK && route === '#/help') return [route, lazy('도움 요청', () => import('./pages/help.ts').then((x) => x.helpPage()))];
    if (route === '#/my-info') return [route, lazy('개인정보와 약관', () => import('./pages/welcome.ts').then((x) => x.myInfoPage()))];
    if (TALK && route === '#/talk-admin') return [route, lazy('관리자', () => import('./pages/talk-admin.ts').then((x) => x.talkAdminPage()))];
    if (TALK && route === '#/later') return [route, lazy('예약함', () => import('./pages/later.ts').then((x) => x.laterPage()))];
    if (route === '#/anniv') return [route, lazy('기념일', () => import('./pages/anniv.ts').then((x) => x.annivPage()))];
    if (route === '#/join') return [route, lazy('초대', () => import('./talk/invite.ts').then((x) => x.joinPage()))];
    if (route === '#/friends') return [route, lazy('친구', () => import('./pages/talk.ts').then((x) => x.friendsPage()))];
  }
  if (route === '#/u') { const n = (new URLSearchParams(query).get('nick') ?? '').slice(0, 20); return [route, lazy('프로필', () => import('./pages/profile.ts').then((x) => x.userPage(n)))]; }
  const mi = /^#\/mall\/i\/([\w%-]+)$/.exec(route!);
  if (mi) return [route!, lazy('상품', () => import('./pages/mall.ts').then((x) => x.mallItemPage(decodeURIComponent(mi[1]!))))];
  switch (route) {
    case '#/mall': return [`${route}?${query ?? ''}`, lazy('쇼핑몰', () => import('./pages/mall.ts').then((x) => x.mallPage()))];
    case '#/goods': return [route, lazy('굿즈 샵', () => import('./pages/goods.ts').then((x) => x.goodsPage()))];
    case '#/mall/cart': return [route, lazy('장바구니', () => import('./pages/mall.ts').then((x) => x.mallCartPage()))];
    case '#/mall/my': return [route, lazy('내 가게', () => import('./pages/mall-seller.ts').then((x) => x.mallSellerPage()))];
    case '#/mall/staff': return [route, lazy('직원으로 일하는 가게', () => import('./mall/staff-ui.ts').then((x) => x.staffPage()))];
    case '#/categories': return [route, lazy('업종 전체', () => import('./pages/places.ts').then((x) => x.categoriesPage()))];
    case '#/places': return [`${route}?${query}`, lazy('장소 찾기', () => import('./pages/places.ts').then((x) => x.placesPage()))];
    case '#/widgets': return [route, lazy('내 위젯', () => import('./pages/lists.ts').then((x) => x.widgetsPage()))];
    case '#/games': return [route, lazy('게임 전체', () => import('./pages/lists.ts').then((x) => x.gamesPage()))];
    case '#/menu': return [route, lazy('전체 메뉴', () => import('./pages/menu.ts').then((x) => x.menuPage()))];
    case '#/theme': return [route, lazy('테마와 색', () => import('./pages/theme.ts').then((x) => x.themePage()))];
    case '#/play': return [route, lazy('게임', () => import('./pages/lounge.ts').then((x) => x.loungePage()))];
    case '#/stores': return [route, lazy('매장', () => import('./pages/play.ts').then((x) => x.storesPage()))];
    case '#/memory': return [route, lazy('카드 뒤집기', () => import('./pages/memory.ts').then((x) => x.memoryPage(store)))];
    case '#/shoot': return [route, lazy('상품 격파', () => import('./pages/shoot.ts').then((x) => x.shootPage(store)))];
    case '#/quiz': return [route, lazy('가격 맞히기', () => import('./pages/quiz.ts').then((x) => x.quizPage()))];
    case '#/game': return [route, lazy('경매 게임', () => import('./pages/game-list.ts').then((x) => x.gameListPage()))];
    case '#/fraud': return [route, lazy('내 신고', () => import('./talk/fraud.ts').then((x) => x.fraudPage()))];
    case '#/quote-doc': return [route, lazy('견적서 만들기', () => import('./talk/quote-doc.ts').then((x) => x.quoteDocPage()))];
    case '#/card': return [route, lazy('카드·포스터 만들기', () => import('./pages/card-maker.ts').then((x) => x.cardPage()))];
    case '#/poll': return [route, lazy('오픈 투표', () => import('./talk/open-poll.ts').then((x) => x.pollPage(new URLSearchParams(query).get('id'))))];
    case '#/survey': return [route, lazy('설문', () => import('./talk/open-survey.ts').then((x) => x.surveyPage(new URLSearchParams(query).get('id'))))];
    case '#/sing': { const q = new URLSearchParams(query); return [route, !TALK || q.get('k') === 'score' ? lazy('노래 점수', () => import('./pages/sing.ts').then((x) => x.singPage())) : q.get('k') === 'mr' ? lazy('노래방', () => import('./pages/mr.ts').then((x) => x.mrPage(q.get('id') ?? ''))) : lazy('노래방', () => import('./pages/karaoke.ts').then((x) => x.karaokePage(q.get('room') ?? '')))]; }
    case '#/yut': return [route, lazy('윷놀이', () => import('./pages/yut.ts').then((x) => x.yutPage()))];
    case '#/face-play': return [route, lazy('표정 놀이방', () => import('./pages/face-play.ts').then((x) => x.facePlayPage()))];
    case '#/flea': return [route, lazy('벼룩시장', () => import('./pages/square.ts').then((x) => x.fleaPage()))];
    case '#/bid': return [route, lazy('실시간 입찰', () => import('./pages/bid.ts').then((x) => x.bidPage()))];
    case '#/auction2': return [route, lazy('이색 경매', () => import('./pages/auction2.ts').then((x) => x.auction2Page()))];
    case '#/live': return [route, lazy('실시간 경매', () => import('./pages/live.ts').then((x) => x.livePage()))];
    case '#/me': return [route, lazy('내 정보', () => import('./pages/me.ts').then((x) => x.mePage()))];
    case '#/type16': return [route, lazy('16가지 성격 유형', () => import('./pages/type16.ts').then((x) => x.type16Page()))];
    case '#/cards': return [route, lazy('카드 뉴스', () => import('./pages/cards.ts').then((x) => x.cardsPage()))];
    case '#/deals': return [route, lazy('가격 제안과 견적', () => import('./pages/deals.ts').then((x) => x.dealsPage()))];
    case '#/haggle': return [route, lazy('흥정 경매', () => import('./pages/haggle.ts').then((x) => x.hagglePage()))];
    case '#/prize': return [route, lazy('경품 응모', () => import('./pages/prize.ts').then((x) => x.prizePage()))];
    case '#/roulette': return [route, lazy('매장 룰렛', () => import('./pages/fun.ts').then((x) => x.funPage()))];
    case '#/jackpot': return [route, lazy('상품 맞추기', () => import('./pages/jackpot.ts').then((x) => x.jackpotPage()))];
    case '#/lotto': return [route, lazy('로또 행운 번호', () => import('./pages/lotto.ts').then((x) => x.lottoPage()))];
    case '#/farm': return [route, lazy('텃밭', () => import('./pages/farm.ts').then((x) => x.farmPage()))];
    case '#/raffle': return [route, lazy('매일 포인트', () => import('./pages/raffle.ts').then((x) => x.rafflePage()))];
    case '#/interests': return [route, lazy('관심사', () => import('./pages/interests.ts').then((x) => x.interestsPage()))];
    case '#/events': return [route, lazy('공연·행사', () => import('./pages/events.ts').then((x) => x.eventsPage()))];
    case '#/missions': return [route, lazy('오늘의 미션', () => import('./pages/extras.ts').then((x) => x.missionsPage()))];
    case '#/ranking': return [route, lazy('랭킹', () => import('./pages/extras.ts').then((x) => x.rankingPage()))];
    case '#/ranking/board': return [route, lazy('커뮤니티 순위', () => import('./pages/board-rank.ts').then((x) => x.boardRankPage()))];
    case '#/invite': return [route, lazy('친구 초대', () => import('./pages/extras.ts').then((x) => x.invitePage()))];
    case '#/stamp': { const code = (new URLSearchParams(query).get('c') ?? '').slice(0, 80); return [route, lazy('매장 도장', () => import('./pages/extras.ts').then((x) => x.stampQrPage(code)))]; }
    case '#/stamps': return [route, lazy('단골 스탬프', () => import('./pages/extras.ts').then((x) => x.stampsPage()))];
    case '#/inbox': return [route, lazy('알림함', () => import('./pages/extras.ts').then((x) => x.inboxPage()))];
    case '#/goals': return [route, lazy('목표 모으기', () => import('./pages/goals.ts').then((x) => x.goalsPage()))];
    case '#/orders': return [route, lazy('내 주문', () => import('./pages/orders.ts').then((x) => x.ordersPage()))];
    case '#/donate': return [route, lazy('기부와 응원', () => import('./pages/donate.ts').then((x) => x.donatePage()))];
    case '#/ticker': return [route, lazy('흐르는 소식 고르기', () => import('./pages/ticker-set.ts').then((x) => x.tickerSetPage()))];
    case '#/wallet': return [route, lazy('쿠폰 지갑', () => import('./pages/extras.ts').then((x) => x.walletPage()))];
    case '#/steps': return [route, lazy('걸음 수', () => import('./pages/steps.ts').then((x) => x.stepsPage()))];
    case '#/health': return [route, lazy('건강', () => import('./pages/health.ts').then((x) => x.healthPage()))];
    case '#/perks': return [route, lazy('포인트 더 받기', () => import('./pages/perks.ts').then((x) => x.perksPage()))];
    case '#/favorites': return [route, lazy('찜', () => import('./pages/market.ts').then((x) => x.favoritesPage()))];
    case '#/nearby': return [route, lazy('동네 매장', () => import('./pages/market.ts').then((x) => x.nearbyPage()))];
    case '#/owner': return [route, lazy('사장님', () => import('./pages/owner.ts').then((x) => x.ownerPage()))];
    case '#/fortune': return [route, lazy('운세', () => import('./pages/fortune.ts').then((x) => x.fortunePage()))];
    case '#/ad-info': return [route, lazy('매장 광고 안내', () => import('./pages/adinfo.ts').then((x) => x.adInfoPage()))];
    case '#/badges': return [route, lazy('배지', () => import('./pages/badges.ts').then((x) => x.badgesPage()))];
    case '#/arcade': return [route, lazy('무료 게임', () => import('./pages/arcade.ts').then((x) => x.arcadeListPage()))];
    case '#/trivia': return [route, lazy('상식 퀴즈', () => import('./pages/trivia.ts').then((x) => x.triviaListPage()))];
    case '#/videos': { const q = new URLSearchParams(query); if (TALK && !q.get('v') && !q.get('k')) return [route, lazy('영상', () => import('./pages/tops-talk.ts').then(async (x) => ({ title: '영상', el: await x.videoList() })))]; return [`${route}?${query ?? ''}`, { ...lazy('영상', () => import('./pages/videos.ts').then((x) => x.videosPage(q.get('v') ?? '', q.get('k') === 'ad'))), immersive: true }]; }
    case '#/video-ads': return [route, lazy('영상 광고 보기', () => import('./pages/video-ads.ts').then((x) => x.videoAdsPage()))];
    case '#/results': return [route, lazy('경매 결과·시세', () => import('./pages/results.ts').then((x) => x.resultsPage()))];
    case '#/profile': return [route, lazy('내 프로필', () => import('./pages/profile.ts').then((x) => x.profilePage()))];
    case '#/mybox': return [route, lazy('내 경매함', () => import('./pages/mybox.ts').then((x) => x.myboxPage()))];
    case '#/points': return [route, lazy('포인트 현황', () => import('./pages/points.ts').then((x) => x.pointsPage()))];
    case '#/my-rank': return [route, lazy('계급과 포인트', () => import('./pages/rank-guide.ts').then((x) => x.rankGuidePage(new URLSearchParams(query).get('tab') ?? '')))];
    case '#/history': return [route, lazy('포인트 내역', () => import('./pages/history.ts').then((x) => x.historyPage()))];
    case '#/exchange': if (TALK) return [route, lazy('까까바 앱으로 보내기', () => import('./pages/point-send.ts').then((x) => x.pointSendPage()))]; return [route, lazy('포인트 교환', () => import('./pages/exchange.ts').then((x) => x.exchangePage()))];
    default: return ['#/', homePage()];
  }
}

/** 관리자가 끈 기능에 들어왔을 때 */
const offPage = (): Page => ({ title: '업데이트 중', el: h('section', { class: 'empty-state' },
  h('p', { class: 'empty-state__title' }, '업데이트 중이에요'), h('p', {}, '조금 뒤에 다시 이용해 주세요.'), h('a', { class: 'btn', href: '#/' }, '홈으로')) });

let talk: typeof import('./talk/session.ts') | null = null, turn = 0;
const JOINED = 'kkb-joined', joinedAs = () => `${talk?.client?.session.userId} ${TERMS_V}`;
const stage = (): Stage => {
  if (!TALK) return 'open';
  let joined = false; try { joined = localStorage.getItem(JOINED) === joinedAs(); } catch { /* 저장소를 쓸 수 없는 환경 */ }
  const next = stageOf(talk?.client, joined), c = talk?.client; if (next !== 'open' || !c || named(c.session.userId)) return next;
  if (naming.user !== c.session.userId) { // 아이디가 이름으로 보이는 회원인지 서버에 확인한 뒤 연다. 확인하지 못하면 이번에는 열고 다음에 다시 본다
    naming = { user: c.session.userId, now: 'wait' }; const mine = naming;
    void import('./pages/rename.ts').then((x) => x.mustRename(c)).then((x) => { mine.now = x ? 'rename' : 'open'; if (!x) markNamed(mine.user); }, () => { mine.now = 'open'; }).then(() => { if (naming === mine) void navigate(); });
  }
  return naming.now;
};
let at: Stage | null = null, adsAsked = false, naming: { user: string; now: Stage } = { user: '', now: 'wait' };
function askAds() {
  const c = talk?.client; if (adsAsked || at !== 'open' || !c?.ready || !adCheckDue(c.account.get(CONSENT), Date.now())) return;
  adsAsked = true; void import('./pages/welcome.ts').then((x) => x.confirmAds(c)).catch(() => { adsAsked = false; });
}
/** 안드로이드 앱: 연락처에 있는 회원을 친구로 */
function syncPhone() { const c = talk?.client; if (inApp()) void import('./talk/app-notes.ts').then((x) => x.appNotes()).catch(() => {}); if (at === 'open' && c?.ready) void import('./talk/invited.ts').then((x) => x.syncInvites(c)).catch(() => {}); // 초대로 이어진 사람을 서로 친구로
   if (at === 'open' && c?.ready && (inApp() || localStorage.getItem(`kkb-sync:${c.session.userId}`))) void import('./talk/phone-sync.ts').then((x) => x.startSync(c)).catch(() => {}); if (at === 'open' && c?.ready) void import('./talk/profile-nudge.ts').then((x) => x.nudgeProfile(c)).catch(() => {}); }
let joinedNow = false;
async function navigate() {
  const my = ++turn;
  if (TALK && !talk) { try { talk = await import('./talk/session.ts'); } catch { /* 아래에서 다시 시도 화면 */ } if (my !== turn) return; }
  const code = TALK ? inviteIn(location.hash) : ''; if (code) holdInvite(code);
  const ref = refIn(location.hash); if (ref) holdRef(ref);
  talk?.restore();
  const next = stage(); if (TALK && next !== 'open') holdAdd(location.hash); // 로그인 전에 받은 친구 링크는 가입 뒤에 쓴다
  gate.locked = next !== 'open';
  if (gate.locked && next === at) return; // 주소만 바뀌면 적던 글이 지워지지 않게 그대로 둔다
  const opened = TALK && at !== 'open' && next === 'open';
  if (next === 'welcome' || next === 'rename') joinedNow = true; // 이 기기에서 방금 가입하는 중
  at = talk || !TALK ? next : null;
  try { if (next === 'login') localStorage.removeItem(JOINED); else if (TALK && next === 'open') localStorage.setItem(JOINED, joinedAs()); } catch { /* 저장소를 쓸 수 없는 환경 */ }
  if (at === 'open' && !opened && wide.matches && current?.swap?.(location.hash)) return;
  current?.dispose?.();
  if (next !== 'open') { // 가입을 마치기 전에는 메뉴 없이 이 화면만. 마치면 'kkb-talk' 소식을 받아 원래 가려던 화면을 연다
    current = next === 'rename' ? lazy('아이디와 이름 정하기', () => import('./pages/rename.ts').then((x) => x.renamePage(() => { naming.now = 'open'; void navigate(); }))) : next === 'welcome' ? lazy('환영해요', () => import('./pages/welcome.ts').then((x) => x.welcomePage()))
      : talk?.talkPage('로그인', () => []) ?? { title: '로그인', el: retryView(() => void navigate()) };
    renderShell(root, { ...current, el: h('main', { class: 'gate' }, current.el), immersive: true }, '');
  } else {
    if (opened && !code && heldInvite()) history.replaceState(history.state, '', '#/join'); // 초대 링크로 와서 로그인이나 가입을 마쳤다
    const fresh = joinedNow; joinedNow = false; // 가입 직후 한 번만 추천 코드를 쓴다(그 뒤 대화 속 링크로 들어온 코드는 쓰지 않는다)
    const me = talk?.client?.session.userId ?? '';
    if (fresh && heldRef()) markJoinRef(heldRef(), me); holdRef(''); // 가입할 때 가진 코드만 표시해 두고, 링크로 들어온 코드는 버린다
    if (TALK) void import('./ui/referral.ts').then((x) => { void x.offerWelcome(me); if (joinRef(me)) void x.claimRef(me); }).catch(() => {}); // 웰컴 게임. 초대 링크로 와서 방금 가입했을 때만 초대 포인트(이미 회원이면 화면만 열린다)
    if (TALK) void import('./stats/seen.ts').then((x) => x.seen('app', '', 'view')).catch(() => {});
    if (talkOnly() && /^(#\/?)?$/.test(location.hash)) history.replaceState(history.state, '', '#/talk');
    const path = location.hash || '#/'; // 물음표 뒤까지 본다('#/insight?k=shop'은 통계 스위치를 따른다)
    // 로그인 전에 기능 목록을 못 받았으면(쇼핑 서버가 로그인을 요구) 꺼진 것으로 보인다. 막기 전에 한 번 더 받아 본다(받은 뒤면 바로 끝난다)
    if (!routeOn(path)) { await Promise.race([loadFeatures(), new Promise((ok) => setTimeout(ok, 3000))]); if (my !== turn || (location.hash || '#/') !== path) return; }
    const [route, page] = routeOn(path) ? resolve(location.hash) : ['#/off', offPage()] as [string, Page];
    current = page;
    if (route !== '#/off') noteRecent(location.hash);
    const draw = () => renderShell(root, page, route), vt = (document as { startViewTransition?: (f: () => void) => unknown }).startViewTransition;
    if (vt && !prefersReducedMotion() && document.visibilityState === 'visible') vt.call(document, draw); else draw(); // 화면이 바뀔 때 부드럽게 넘어간다
    if (TALK && talk?.client) offerSetup(() => { const c = talk?.client; if (c) void import('./talk/app-setup.ts').then((x) => x.openAppSetup(c)).catch(() => toast('설정을 열지 못했어요. 다시 눌러 주세요.', 'err')); });
  }
  window.scrollTo(0, 0); askAds(); syncPhone();
  if (TALK && at === 'open') void loadFeatures().then(async () => { if (featureOn('surveyplus') && my === turn) await (await import('./ui/survey-card.ts')).offerSurvey(); }).catch(() => {});
}
window.addEventListener('hashchange', navigate);
wide.onchange = () => { if (/^#\/talk(\/r\/|$)/.test(location.hash)) void navigate(); };
if (TALK) window.addEventListener('kkb-talk', () => {
  const go = () => { if (stage() !== at) void navigate(); else { askAds(); syncPhone(); } };
  // 로그인 전에는 기능 목록을 못 받았을 수 있다. 쇼핑 서버가 느려도 톡은 3초 안에 연다
  if (at === 'login' && talk?.client) void Promise.race([loadFeatures(), new Promise((ok) => setTimeout(ok, 3000))]).then(go); else go();
});
{ // 앱 안 브라우저에서 바깥 브라우저로 넘어오며 실어 온 초대 코드
  const u0 = new URL(location.href), rf = refIn(u0.search); if (u0.searchParams.has('kkb_ref')) { if (rf) holdRef(rf); u0.searchParams.delete('kkb_ref'); history.replaceState(history.state, '', u0.pathname + u0.search + u0.hash); }
  const u = new URL(location.href), inv = u.searchParams.get('kkb_inv');
  if (inv !== null) { if (/^[A-Za-z0-9-]{8,12}$/.test(inv)) holdInvite(inv); u.searchParams.delete('kkb_inv'); history.replaceState(history.state, '', u.pathname + u.search + (u.hash || (inv ? '#/join' : ''))); }
}
const phoneBack = () => { if (TALK && matchMedia('(pointer: coarse)').matches) startBack(() => toast('한 번 더 누르면 앱이 닫혀요')); };
const socialReturn = TALK && (new URL(location.href).searchParams.has('loginToken') || new URL(location.href).searchParams.has('kkb_sso'));
if (socialReturn) {
  void import('./talk/session.ts').then((x) => x.finishSocialLogin()).then(() => { phoneBack(); location.hash = '#/talk'; }).catch((e: unknown) => { location.hash = '#/talk'; toast((e as { code?: unknown })?.code === 'M_LIMIT_EXCEEDED' ? '잠시 후 다시 시도해 주세요. 로그인 시도가 많아 5분쯤 기다려야 해요.' : '간편 로그인을 완료하지 못했어요. 다시 시도해 주세요.', 'err'); }).finally(() => void loadFeatures().finally(navigate));
} else {
  phoneBack();
  let want: string | null = null; try { want = localStorage.getItem('kkb-talk-lang'); } catch { /* 저장소를 쓸 수 없는 환경 */ }
  const chosen = !/^ko/i.test(want ?? navigator.language); // 고른 언어, 없으면 휴대폰 설정 언어
  const ready = chosen ? import('./talk/i18n/index.ts').then((x) => x.setLang(x.savedLang())).then(relabel).catch(() => {}) : null; // 번역을 못 받으면 한국어로 연다
  void Promise.all([loadFeatures(), ready]).finally(navigate);
}
gate.locked = TALK; // 첫 화면이 열릴 때 로그인 여부로 바뀐다
startLiveReminders();
startBidReminders();
startStoreAds();
startPwa();
startPinch(); if (matchMedia('(hover: hover) and (pointer: fine)').matches) void import('./ui/hscroll.ts').then((m) => m.startRows()).catch(() => {});
if (TALK) startFull();
void import('./ui/alive.ts').then((x) => x.startAlive()).catch(() => {}); // 단추가 살아 움직이는 부품. 못 받아도 단추는 그대로 눌린다
void import('./ui/touch-fx.ts').then((x) => x.startTouchFx()).catch(() => {}); // 누른 자리 물결과 카드 기울기. 보이기만 한다
