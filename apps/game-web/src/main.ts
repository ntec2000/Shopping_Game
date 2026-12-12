import { jackpotPage } from './pages/jackpot.ts';
import { lottoPage } from './pages/lotto.ts';
import { farmPage } from './pages/farm.ts';
import { rafflePage } from './pages/raffle.ts';
import { interestsPage } from './pages/interests.ts';
import { eventsPage } from './pages/events.ts';
import { inboxPage, invitePage, missionsPage, rankingPage, stampsPage, walletPage } from './pages/extras.ts';
import { healthPage } from './pages/health.ts';
import { favoritesPage, nearbyPage } from './pages/market.ts';
import { ownerPage } from './pages/owner.ts';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './styles.css';
import { renderShell, type Page } from './ui/shell.ts';
import { homePage } from './pages/home.ts';
import { gameListPage } from './pages/game-list.ts';
import { gamePlayPage } from './pages/game-play.ts';
import { videosPage } from './pages/videos.ts';
import { historyPage } from './pages/history.ts';
import { exchangePage } from './pages/exchange.ts';
import { playHubPage, storePage, storesPage } from './pages/play.ts';
import { memoryPage } from './pages/memory.ts';
import { shootPage } from './pages/shoot.ts';
import { quizPage } from './pages/quiz.ts';
import { mePage } from './pages/me.ts';
import { livePage } from './pages/live.ts';
import { funPage } from './pages/fun.ts';
import { fortunePage } from './pages/fortune.ts';
import { fortuneSubPage } from './pages/fortune-more.ts';
import { adInfoPage } from './pages/adinfo.ts';
import { badgesPage } from './pages/badges.ts';
import { arcadeListPage, arcadePlayPage } from './pages/arcade.ts';
import { triviaListPage, triviaPlayPage } from './pages/trivia.ts';
import { startLiveReminders } from './ui/live-remind.ts';
import { startStoreAds } from './ui/storeads.ts';
import type { EasyKind } from './api/index.ts';
import { loadFeatures, routeOn } from './ui/features.ts';
import { h } from './ui/dom.ts';

const root = document.getElementById('app')!;
let current: Page | null = null;

function resolve(hash: string): [string, Page] {
  const [route, query = ''] = (hash || '#/').split('?');
  const store = /^[\w-]{1,40}$/.test(new URLSearchParams(query).get('store') ?? '') ? new URLSearchParams(query).get('store') : null;
  const m = /^#\/game\/([\w-]{1,64})$/.exec(route!);
  if (m) return [route!, gamePlayPage(m[1]!)];
  const st = /^#\/store\/([\w-]{1,40})$/.exec(route!);
  if (st) return [route!, storePage(st[1]!)];
  const tv = /^#\/trivia\/([a-z]{2,20})$/.exec(route!);
  if (tv) return [route!, triviaPlayPage(tv[1]!)];
  const fm = /^#\/fortune\/(saju|tojeong|match|name|iching|star|tarot)$/.exec(route!);
  if (fm) return [route!, fortuneSubPage(fm[1]!)];
  const am = /^#\/arcade\/([a-z0-9]+)$/.exec(route!);
  if (am) return [route!, arcadePlayPage(am[1]!)];
  const ez = /^#\/easy\/(hilo|cheapest|whichstore|budget|flash)$/.exec(route!);
  if (ez) return [route!, quizPage(ez[1] as EasyKind)];
  switch (route) {
    case '#/play': return [route, playHubPage()];
    case '#/stores': return [route, storesPage()];
    case '#/memory': return [route, memoryPage(store)];
    case '#/shoot': return [route, shootPage(store)];
    case '#/quiz': return [route, quizPage()];
    case '#/game': return [route, gameListPage()];
    case '#/live': return [route, livePage()];
    case '#/me': return [route, mePage()];
    case '#/roulette': return [route, funPage()];
    case '#/jackpot': return [route, jackpotPage()];
    case '#/lotto': return [route, lottoPage()];
    case '#/farm': return [route, farmPage()];
    case '#/raffle': return [route, rafflePage()];
    case '#/interests': return [route, interestsPage()];
    case '#/events': return [route, eventsPage()];
    case '#/missions': return [route, missionsPage()];
    case '#/ranking': return [route, rankingPage()];
    case '#/invite': return [route, invitePage()];
    case '#/stamps': return [route, stampsPage()];
    case '#/inbox': return [route, inboxPage()];
    case '#/wallet': return [route, walletPage()];
    case '#/health': return [route, healthPage()];
    case '#/favorites': return [route, favoritesPage()];
    case '#/nearby': return [route, nearbyPage()];
    case '#/owner': return [route, ownerPage()];
    case '#/fortune': return [route, fortunePage()];
    case '#/ad-info': return [route, adInfoPage()];
    case '#/badges': return [route, badgesPage()];
    case '#/arcade': return [route, arcadeListPage()];
    case '#/trivia': return [route, triviaListPage()];
    case '#/videos': return [route, videosPage()];
    case '#/history': return [route, historyPage()];
    case '#/exchange': return [route, exchangePage()];
    default: return ['#/', homePage()];
  }
}

/** 관리자가 끈 기능에 들어왔을 때 */
const offPage = (): Page => ({ title: '잠시 쉬는 중', el: h('section', { class: 'empty-state' },
  h('p', { class: 'empty-state__title' }, '지금은 쉬고 있는 기능이에요'), h('p', {}, '다른 게임을 즐겨 보세요.'), h('a', { class: 'btn', href: '#/' }, '홈으로')) });

function navigate() {
  current?.dispose?.();
  const [route, page] = routeOn((location.hash || '#/').split('?')[0]!) ? resolve(location.hash) : ['#/off', offPage()];
  current = page;
  renderShell(root, page, route);
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', navigate);
void loadFeatures().finally(navigate);
startLiveReminders();
startStoreAds();
