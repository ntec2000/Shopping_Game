import { companyFooter } from '../market/widgets.ts';
import { outsideChoice } from './outside.ts';
import { watchScrollRows } from './scrollx.ts';
import { burst } from './fx.ts';
import { CO } from '../company.ts';
import { sfxOn, setSfx } from './sfx.ts';
import { promoBar } from './promo.ts';
import { liveBar, talkLiveBar } from './livebar.ts';
import { api } from '../api/index.ts';
import { closeOrBack } from '../bridge.ts';
import { appRow } from './kkakkaba-app.ts';
import { fmtNum, h, locale, prefersReducedMotion, raw, retr, toast, tr } from './dom.ts';
import { icBack, icBell, icChat, icGame, icGavel, icGift, icGlobe, icHome, icMenu, icMute, icPlay, icSearch, icSlip, icSound, icFriends, icUser } from './icons.ts';
import { TALK } from '../talk/flag.ts';
import { fullBtn } from './fullscreen.ts';
import { adCarousel, adSlot } from './ads.ts';
import { featureOn, hideOff, routeOn, showAdminLink, talkOnly } from './features.ts';

export interface Page { el: HTMLElement; dispose?: () => void; title?: string; immersive?: boolean;
  /** 톡 앱 탭 화면: 제목 자리에 넣을 것과 오른쪽 위 아이콘 */ lead?: HTMLElement; tools?: HTMLElement[];
  /** 주소가 바뀌어도 화면이 스스로 바꿨으면 true (PC의 톡 두 칸) */ swap?: (hash: string) => boolean }

const pointSay = h('span', { class: 'sr-only' }, '내 포인트 내역 보기'); // 읽어 주는 기기에 숫자와 함께 들리게
export const pointPill = h('a', { class: 'pill num', href: '#/history', hidden: true }); // 포인트를 받아 오기 전에는 빈 알약(-)을 보이지 않는다
const pointNum = h('span', {}, '-');
pointPill.append(h('span', { class: 'coin', 'aria-hidden': 'true' }, 'P'), pointNum, pointSay);
let shown: number | null = null;
/** 포인트가 늘면 숫자가 올라가며 바뀐다 (줄인 움직임 설정이면 바로 바뀜) */
export async function refreshPoints(points?: number) {
  const v = points ?? (await api.summary().catch(() => null))?.points;
  if (v === undefined) return;
  pointPill.hidden = false;
  if (TALK) void import('./promotion.ts').then((x) => x.checkPromotion()).catch(() => {}); // 진급했는지
  const from = shown ?? v; shown = v;
  if (v <= from || prefersReducedMotion()) { pointNum.textContent = fmtNum(v); return; }
  pointPill.classList.remove('is-up'); void pointPill.offsetWidth; pointPill.classList.add('is-up'); burst(pointPill, 8); // 포인트가 쌓이는 순간: 동전이 튀고 숫자가 올라간다
  const t0 = performance.now(), dur = 700;
  const step = (t: number) => { const k = Math.min(1, (t - t0) / dur), e = 1 - (1 - k) ** 3;
    pointNum.textContent = fmtNum(Math.round(from + (v - from) * e)); if (k < 1 && shown === v) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

type Tab = [string, string, () => SVGElement, RegExp];
const T_TALK = /^#\/(talk|friends|story|calendar|club|board|join)\b/, T_GIFT = /^#\/(video-ads|perks|missions|play|g|wallet|points|history|exchange|goals|badges|ranking|invite|stamps?|raffle|prize|donate|farm|memory|shoot|quiz|easy|trivia|arcade|roulette|jackpot|lotto|fortune)\b/, T_BOOK = /^#\/(bookings|orders|parcels|travel)\b/;
const T_GAME = /^#\/(game|haggle)\b/, T_HOME = /^#\/((stores?|live|bid|auction2|deals|nearby|favorites|shops|shop-center|market-talk|categories|places|games|widgets|flea|videos|shorts|mall|goods|results|mybox|events|cards)\b|$)/, T_ME: Pick<RegExp, 'test'> = { test: (r) => ![T_TALK, T_GIFT, T_BOOK, T_HOME, T_GAME].some((x) => x.test(r)) };
/** 톡만 열기를 켰을 때는 홈·리워드·예약을 숨기고, 그 자리에 친구를 둔다 */
const ONLY_TABS: Tab[] = [['#/talk', '톡', icChat, /^#\/(talk|join)\b/], ['#/friends', '친구', icFriends, /^#\/(friends|calendar)\b/], ['#/me', '마이', icUser, /^#\/(?!(talk|join|friends|calendar)\b)./]];
const TABS: Tab[] = TALK ? [
  ['#/', '홈', icHome, T_HOME], ['#/talk', '톡', icChat, T_TALK], ['#/game', '쇼핑게임', icGame, T_GAME], ['#/perks', '리워드', icGift, T_GIFT], ['#/bookings', '예약', icSlip, T_BOOK], ['#/me', '마이', icUser, T_ME as RegExp],
] : [
  ['#/', '홈', icHome, /^#\/$/],
  ['#/play', '게임', icGame, /^#\/(play|g|memory|shoot|quiz|easy|stores?|fortune|roulette|trivia|jackpot|lotto|events)\b/],
  ['#/live', '경매', icGavel, /^#\/(live|bid|game|haggle)\b/],
  ['#/videos', '영상', icPlay, /^#\/videos\b/],
  ['#/me', '내 정보', icUser, /^#\/(me|history|exchange)\b/],
];

/** 다음 실시간 경매까지 남은 시간. 15분마다(00·15·30·45분) 열린다. */
import { LIVE_PERIOD_MS, nextAuctionMs } from './live-time.ts';
export { LIVE_PERIOD_MS, nextAuctionMs };
const soundBtn = h('button', { class: 'icon-btn sound-btn', type: 'button' });
function paintSound() { const on = sfxOn(); soundBtn.replaceChildren(on ? icSound() : icMute()); soundBtn.setAttribute('aria-label', tr(on ? '효과음 끄기' : '효과음 켜기')); soundBtn.setAttribute('aria-pressed', String(on)); }
soundBtn.addEventListener('click', () => { setSfx(!sfxOn()); paintSound(); }); document.addEventListener('kkb-sfx', paintSound); paintSound();
const liveClock = h('span', { class: 'tab-live__clock num' });
function paintClock() {
  if (Date.now() % LIVE_PERIOD_MS < 600_000) { liveClock.textContent = 'LIVE'; liveClock.classList.add('is-live'); return; } // 진행 중 (10분)
  liveClock.classList.remove('is-live');
  const s = Math.ceil(nextAuctionMs() / 1000); liveClock.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
setInterval(paintClock, 1000); paintClock();

const langCode = h('span', { class: 'lang-btn__c' }, 'KO');
const langBtn = h('button', { class: 'icon-btn lang-btn', type: 'button', 'aria-label': '언어/Language', onclick: () => void import('../talk/lang-ui.ts').then((x) => x.openLang()).catch(() => toast('언어를 불러오지 못했어요', 'err')) }, icGlobe(), langCode);
/** 언어를 불러온 뒤, 그 전에 만들어진 버튼의 이름을 다시 붙인다 */
export const relabel = () => { for (const x of [promoBar, liveBar]) { retr(x); if (x.shadowRoot) retr(x.shadowRoot); } langCode.textContent = locale().slice(0, 2).toUpperCase(); paintSound(); pointSay.textContent = tr('내 포인트 내역 보기'); };
/** 채팅 탭의 안 읽은 수. 톡 화면 묶음이 'kkb-talk' 이벤트로 알려 준다 */
const talkCount = h('i', { class: 'tab__n num', hidden: true });
window.addEventListener('kkb-talk', (e) => { const n = (e as CustomEvent<number>).detail; talkCount.hidden = !n; talkCount.textContent = n > 99 ? '99+' : String(n); talkCount.setAttribute('aria-label', tr(`안 읽은 메시지 ${n}개`)); void navigator.setAppBadge?.(n || 0).catch(() => {}); });

let watcher: MutationObserver | null = null;
/** 꺼진 기능 링크 숨김: 꺼진 게 있을 때만 화면 변화를 지켜본다 */
function watchFeatures(root: HTMLElement) {
  const any = talkOnly() || (['auction', 'live', 'mini', 'quiz', 'video', 'fun', 'arcade', 'badges', 'exchange', 'attendance', 'timer'] as const).some((f) => !featureOn(f));
  if (!any) return;
  hideOff(root);
  if (watcher) return;
  let q = false;
  watcher = new MutationObserver(() => { if (q) return; q = true; requestAnimationFrame(() => { q = false; hideOff(root); }); });
  watcher.observe(root, { childList: true, subtree: true });
}

/** 톡 앱 탭 화면의 큰 제목과 둥근 탭: 제목 왼쪽, 아이콘 오른쪽 */
type Pill = [href: string, label: string];
// 첫 화면 다섯은 시안처럼 둥근 탭 없이, 그 안쪽 화면에서만 보인다
const HOME: Pill[] = [['#/', '홈'], ['#/shops', '가게'], ['#/videos', '영상']], CHAT: Pill[] = [['#/talk', '채팅'], ['#/friends', '친구'], ['#/story', '마이 스토리'], ['#/club', '커뮤니티']],
  GIFT: Pill[] = [['#/perks', '적립'], ['#/missions', '미션'], ['#/play', '게임'], ['#/wallet', '지갑']], BOOK: Pill[] = [['#/bookings', '예약·견적'], ['#/orders', '배달·주문'], ['#/parcels', '택배'], ['#/travel', '여행']];
const HEADS: Record<string, { title: string; pills?: Pill[] }> = { '#/me': { title: '마이페이지' },
  ...Object.fromEntries(([['홈', HOME], ['톡', CHAT], ['리워드', GIFT], ['예약', BOOK]] as const).flatMap(([title, pills]) => pills.map(([href]) => [href, { title, pills }]))) };
const lead = h('h1', { class: 'tabhead__t' }), tools = h('div', { class: 'tabhead__i' });
const toolLink = (href: string, label: string, ic: () => SVGElement) => h('a', { class: 'icon-btn', href, 'aria-label': label }, ic());
/** 옆 메뉴 단추(☰). 톡 앱의 모든 화면에서 맨 오른쪽. 앱 설정도 이 안에 있다 */
const menuBtn = () => { const b = h('button', { class: 'icon-btn menu-btn', type: 'button', 'aria-label': '전체 메뉴', 'aria-haspopup': 'dialog', 'aria-expanded': 'false',
  onclick: () => void import('./drawer.ts').then((x) => x.openDrawer(b)).catch(() => { location.hash = '#/menu'; }) }, icMenu()); return b; };
/** 화면이 준 제목과 아이콘을 위쪽 줄에 넣는다 */
export function fillHead(page: Page, route = '') {
  if (page.lead) lead.replaceChildren(page.lead);
  if (page.tools || route) tools.replaceChildren(
    ...(page.tools ?? (route === '#/' ? [TALK ? null : pointPill, toolLink('#/inbox', '알림함', icBell)] : [toolLink('#/menu', '전체 메뉴에서 찾기', icSearch)])).filter((x) => !!x),
    ...[fullBtn()].filter((x) => !!x), guideBtn(), menuBtn());
}
/** 오른쪽 위 이용 가이드. 아직 한 번도 열지 않았으면 점을 찍는다 (내용은 누를 때 받는다) */
const guideBtn = () => { let s: string[] = []; try { s = JSON.parse(localStorage.getItem('kkb-guide-seen') ?? '[]'); } catch { /* 저장소를 쓸 수 없는 환경 */ }
  return h('button', { class: `icon-btn guide-btn${s.length ? '' : ' is-new'}`, type: 'button', 'aria-label': '이용 가이드', onclick: () => void import('./guide.ts').then((x) => x.openGuide(location.hash.split('?')[0] || '#/')) }, '?'); };
/** 시안의 제목 아래 한 줄 */
const SUB: Record<string, string> = { '#/perks': '광고와 출석으로 포인트 모으기', '#/bookings': '받은 견적과 예약 QR', '#/me': '내 정보와 사장님 모드' };
function tabHead(page: Page, route: string) {
  const { title, pills } = HEADS[route]!, sub = SUB[route];
  lead.replaceChildren(...(sub ? [h('span', { class: 'tabhead__in' }, h('img', { src: './kkakkaba-app.svg', alt: '까까바톡' }), h('span', {}, route === '#/bookings' ? '견적·예약' : title, h('small', {}, sub)))]
    : ['#/', '#/talk'].includes(route) ? [h('img', { class: 'tabhead__logo', src: './kkakkaba-talk-v2.svg', alt: '까까바톡' }), h('span', { class: 'sr-only' }, title)] : [h('span', { class: 'tabhead__name' }, route === '#/friends' ? '친구' : route === '#/story' ? '마이 스토리' : route === '#/club' ? '커뮤니티' : title)])); fillHead(page, route);
  const back = ['#/', '#/talk'].includes(route) ? null : h('button', { class: 'icon-btn tabhead__b', type: 'button', 'aria-label': '뒤로 가기', onclick: () => closeOrBack() }, icBack()); // 첫 화면 둘만 빼고 늘 보인다
  return [h('header', { class: 'tabhead' }, h('div', { class: 'tabhead__row' }, back, lead, tools)), pills && !talkOnly() && !['#/', '#/talk', '#/perks', '#/bookings'].includes(route) ? h('nav', { class: 'talk-start--top headtabs', 'aria-label': '화면 나누기' }, ...pills.map(([href, label]) => h('a', { href, 'aria-current': href === route ? 'page' : undefined }, label))) : null] as const;
}

/** 아직 고르지 않은 사람에게만 첫 화면에서 쿠키 안내를 보인다. 내용은 그때만 받는다 */
function cookieSlot(route: string) {
  if (outsideChoice() || !(route === '#/' || route === '#/talk')) return null;
  const at = h('div', { hidden: true }); void import('./cookie-note.ts').then((x) => at.replaceWith(x.cookieNote())).catch(() => {}); return at;
}
/** 까까바 앱 받기를 아래에 두는 화면: 메뉴와 설정, 가게와 할인권, 포인트를 보는 곳. 대화방과 글 쓰는 화면에는 두지 않는다 */
const APP_ROW = ['#/', '#/me', '#/shops', '#/perks', '#/wallet', '#/bookings', '#/menu', '#/settings', '#/about', '#/friends', '#/points', '#/history', '#/exchange', '#/missions', '#/invite', '#/events', '#/stamps', '#/deals', '#/nearby', '#/stores', '#/mall', '#/notices', '#/help'];
/** 흐르는 소식 한 줄. 모든 화면이 같은 줄을 함께 써서, 화면을 옮겨도 머리줄 바로 아래에 붙어 이어서 흐른다 */
const newsLine = () => { const b = talkLiveBar(); b.classList.add('newsline'); return b; };

/** 톡 앱의 안쪽 화면: 포인트는 모으고 쓰는 화면에서만, 소리 단추는 게임에서만 보인다 */
const PLAY = /^#\/(game|play|arcade|open|adv|live|bid|auction2|haggle|quiz|trivia|memory|shoot|yut|sing|roulette|jackpot|farm|raffle|lotto|prize|world|board-game|3d)\b/, EARN = new RegExp(`${PLAY.source}|^#\\/(history|points|missions|goals|cards|video-ads|invite|emoticons|gifts|stamps|ledger)\\b`);
/** 내 것을 적고 고르는 화면에는 광고를 넣지 않는다 */
const MINE = /^#\/(tools|card|anniv|later|calendar|clock|calc|weather|steps|emoticons|poll|inbox|photos|notices|profile|theme|security|simple|help|ledger|namecards|interpret|music|ticker|interests|insight|ai|pc-login|health|garden|plants|diary|manito|buddy)\b/;
export function renderShell(root: HTMLElement, page: Page, route: string) {
  if (page.immersive) { root.replaceChildren(page.el); return; }
  const title = h('div', { class: 'topbar__title' },
    route === '#/' ? h('img', { src: './kkakkaba-talk-v2.svg', alt: '까까바톡' }) : null,
    route === '#/' ? null : page.title ?? '');
  const tab = TALK && !!HEADS[route];
  const [top, pills] = tab ? tabHead(page, route) : [h('header', { class: 'topbar' },
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': '뒤로 가기', onclick: () => closeOrBack() }, icBack()),
    title, TALK && !EARN.test(route) ? null : pointPill, TALK && !PLAY.test(route) ? null : soundBtn, TALK ? null : langBtn, guideBtn(), TALK ? menuBtn() : h('a', { class: 'icon-btn menu-btn', href: '#/menu', 'aria-label': '전체 메뉴', 'aria-current': route === '#/menu' ? 'page' : undefined }, icMenu())), null];
  const tabs = h('nav', { class: 'tabbar', 'aria-label': '주요 메뉴' },
    h('img', { class: 'tabbar__logo', src: './kkakkaba-talk-v2.svg', alt: '까까바톡' }),
    ...(talkOnly() ? ONLY_TABS : TABS.filter(([href]) => routeOn(href))).map(([href, label, ic, re]) => {
      const live = href === '#/live';
      return h('a', { href, class: live ? 'tab-live' : undefined, 'aria-current': re.test(route) ? 'page' : undefined },
        live ? h('span', { class: 'tab-live__btn' }, ic()) : h('span', { class: 'tab__i' }, ic()), h('span', { class: 'tab__label' }, label), live ? liveClock : href === '#/talk' ? talkCount : null);
    }));
  const admin = !TALK && (route === '#/' || route === '#/me') && showAdminLink()
    ? h('footer', { class: 'site-foot' }, h('span', {}, raw(`© ${CO.name}`)), h('a', { href: './admin/', rel: 'nofollow' }, '관리자')) : null;
  const talk = tab || talkOnly() || /^#\/(talk|friends|join|settings|shop-center|shops|gifts|orders|parcels|pay|my-info|work|memo)\b/.test(route); // 톡 앱 탭 화면에는 홍보 줄을 넣지 않는다 (탭 화면 광고는 화면이 직접 한 칸 넣는다)
  const main = h('main', { class: 'main', id: 'main' }, talk ? null : promoBar, TALK || talk ? null : liveBar, cookieSlot(route), route === '#/' && !TALK ? adCarousel('top') : null, page.el, talk || MINE.test(route) ? null : adSlot('bottom'), TALK && APP_ROW.includes(route.split('?')[0]!) && !talkOnly() ? appRow() : null, route === '#/' || route === '#/me' ? companyFooter() : null, admin);
  const skip = h('a', { class: 'skip', href: '#main', onclick: (e: Event) => { e.preventDefault(); main.setAttribute('tabindex', '-1'); main.focus(); } }, '본문 바로 가기');
  root.replaceChildren(h('div', { class: TALK ? 'app k' : 'app', 'data-tab': tab ? route.slice(2) || 'shop' : undefined }, skip, top, TALK && route !== '#/' ? newsLine() : null, pills, main, tabs));
  watchFeatures(root); watchScrollRows(root);
  void refreshPoints();
}
