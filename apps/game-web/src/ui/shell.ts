import { companyFooter } from '../market/widgets.ts';
import { sfxOn, setSfx } from './sfx.ts';
import { promoBar } from './promo.ts';
import { liveBar } from './livebar.ts';
import { api } from '../api/index.ts';
import { closeOrBack } from '../bridge.ts';
import { fmtNum, h, locale, prefersReducedMotion, retr, toast, tr } from './dom.ts';
import { icBack, icChat, icFriends, icGame, icGavel, icGlobe, icHome, icList, icMenu, icMute, icPlay, icSound, icStore, icUser } from './icons.ts';
import { TALK } from '../talk/flag.ts';
import { adCarousel, adSlot } from './ads.ts';
import { featureOn, hideOff, showAdminLink } from './features.ts';

export interface Page { el: HTMLElement; dispose?: () => void; title?: string; immersive?: boolean }

const pointPill = h('a', { class: 'pill num', href: '#/history', 'aria-label': '내 포인트 내역 보기' });
const pointNum = h('span', {}, '-');
pointPill.append(h('span', { class: 'coin', 'aria-hidden': 'true' }, 'P'), pointNum);
let shown: number | null = null;
/** 포인트가 늘면 숫자가 올라가며 바뀐다 (줄인 움직임 설정이면 바로 바뀜) */
export async function refreshPoints(points?: number) {
  const v = points ?? (await api.summary().catch(() => null))?.points;
  if (v === undefined) { if (shown === null) pointNum.textContent = '-'; return; }
  const from = shown ?? v; shown = v;
  if (v <= from || prefersReducedMotion()) { pointNum.textContent = fmtNum(v); return; }
  pointPill.classList.remove('is-up'); void pointPill.offsetWidth; pointPill.classList.add('is-up');
  const t0 = performance.now(), dur = 700;
  const step = (t: number) => { const k = Math.min(1, (t - t0) / dur), e = 1 - (1 - k) ** 3;
    pointNum.textContent = fmtNum(Math.round(from + (v - from) * e)); if (k < 1 && shown === v) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

const TABS: [string, string, () => SVGElement, RegExp][] = TALK ? [ // 까까바톡 통합판: 친구·채팅·쇼핑·게임·더보기
  ['#/friends', '친구', icFriends, /^#\/friends\b/],
  ['#/talk', '채팅', icChat, /^#\/talk\b/],
  ['#/', '쇼핑', icStore, /^#\/(stores?\b|live\b|bid\b|game\b|haggle\b|nearby\b|favorites\b|$)/],
  ['#/play', '게임', icGame, /^#\/(play|g|memory|shoot|quiz|easy|roulette|trivia|jackpot|arcade|farm|raffle)\b/],
  ['#/me', '더보기', icList, /^#\/(me|fortune|lotto|history|exchange|videos|events|wallet|inbox|perks|ranking|invite|stamps|badges)\b/],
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
soundBtn.addEventListener('click', () => { setSfx(!sfxOn()); paintSound(); }); paintSound();
const liveClock = h('span', { class: 'tab-live__clock num' });
function paintClock() {
  if (Date.now() % LIVE_PERIOD_MS < 600_000) { liveClock.textContent = 'LIVE'; liveClock.classList.add('is-live'); return; } // 진행 중 (10분)
  liveClock.classList.remove('is-live');
  const s = Math.ceil(nextAuctionMs() / 1000); liveClock.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
setInterval(paintClock, 1000); paintClock();

const langCode = h('span', { class: 'lang-btn__c' }, 'KO');
const langBtn = h('button', { class: 'icon-btn lang-btn', type: 'button', 'aria-label': '언어/Language', onclick: () => void import('../talk/lang-ui.ts').then((x) => x.openLang()).catch(() => toast('언어를 불러오지 못했어요', 'err')) }, icGlobe(), langCode);
/** 언어를 불러온 뒤, 그 전에 만들어진 버튼의 이름을 다시 붙인다 */
export const relabel = () => { for (const x of [promoBar, liveBar]) retr(x); langCode.textContent = locale().slice(0, 2).toUpperCase(); paintSound(); pointPill.setAttribute('aria-label', tr('내 포인트 내역 보기')); };
/** 채팅 탭의 안 읽은 수. 톡 화면 묶음이 'kkb-talk' 이벤트로 알려 준다 */
const talkCount = h('i', { class: 'tab__n num', hidden: true });
window.addEventListener('kkb-talk', (e) => { const n = (e as CustomEvent<number>).detail; talkCount.hidden = !n; talkCount.textContent = n > 99 ? '99+' : String(n); talkCount.setAttribute('aria-label', tr(`안 읽은 메시지 ${n}개`)); });

let watcher: MutationObserver | null = null;
/** 꺼진 기능 링크 숨김: 꺼진 게 있을 때만 화면 변화를 지켜본다 */
function watchFeatures(root: HTMLElement) {
  const any = (['auction', 'live', 'mini', 'quiz', 'video', 'fun', 'arcade', 'badges', 'exchange', 'attendance', 'timer'] as const).some((f) => !featureOn(f));
  if (!any) return;
  hideOff(root);
  if (watcher) return;
  let q = false;
  watcher = new MutationObserver(() => { if (q) return; q = true; requestAnimationFrame(() => { q = false; hideOff(root); }); });
  watcher.observe(root, { childList: true, subtree: true });
}

export function renderShell(root: HTMLElement, page: Page, route: string) {
  if (page.immersive) { root.replaceChildren(page.el); return; }
  const title = h('div', { class: 'topbar__title' },
    route === '#/' ? h('img', { src: './kkakkaba-wordmark.png', alt: '까까바' }) : null,
    route === '#/' ? null : page.title ?? '');
  const top = h('header', { class: 'topbar' },
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': '뒤로 가기', onclick: () => closeOrBack() }, icBack()),
    title, h('a', { class: 'icon-btn menu-btn', href: '#/menu', 'aria-label': '전체 메뉴', 'aria-current': route === '#/menu' ? 'page' : undefined }, icMenu()), langBtn, soundBtn, pointPill);
  const tabs = h('nav', { class: 'tabbar', 'aria-label': '주요 메뉴' },
    h('img', { class: 'tabbar__logo', src: './kkakkaba-wordmark.png', alt: '까까바 흥정 게임쇼핑' }),
    ...TABS.map(([href, label, ic, re]) => {
      const live = href === '#/live';
      return h('a', { href, class: live ? 'tab-live' : undefined, 'aria-current': re.test(route) ? 'page' : undefined },
        live ? h('span', { class: 'tab-live__btn' }, ic()) : ic(), h('span', { class: 'tab__label' }, label), live ? liveClock : href === '#/talk' ? talkCount : null);
    }));
  const admin = (route === '#/' || route === '#/me') && showAdminLink()
    ? h('footer', { class: 'site-foot' }, h('span', {}, '© 패스파인더랩스'), h('a', { href: './admin/', rel: 'nofollow' }, '관리자')) : null;
  const talk = /^#\/(talk|friends|login)\b/.test(route); // 로그인·친구·채팅 화면에는 광고·홍보 줄을 넣지 않는다
  const main = h('main', { class: 'main', id: 'main' }, talk ? null : promoBar, talk ? null : liveBar, route === '#/' ? adCarousel('top') : null, page.el, talk ? null : adSlot('bottom'), route === '#/' || route === '#/me' ? companyFooter() : null, admin);
  const skip = h('a', { class: 'skip', href: '#main', onclick: (e: Event) => { e.preventDefault(); main.setAttribute('tabindex', '-1'); main.focus(); } }, '본문 바로 가기');
  root.replaceChildren(h('div', { class: 'app' }, skip, top, main, tabs));
  watchFeatures(root);
  void refreshPoints();
}
