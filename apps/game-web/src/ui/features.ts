import { setShown } from './shown.ts';
import { api, type Feature } from '../api/index.ts';
import { inApp } from '../bridge.ts';
import { TALK } from '../talk/flag.ts';
import { deskInfo } from '../talk/desk.ts';

/** 화면 경로 → 기능 (관리자가 끄면 메뉴를 숨기고 들어와도 안내만 보여 줌) */
const ROUTES: [RegExp, Feature][] = [
  [/^#\/pay\b/, 'pay'], [/^#\/membership\b/, 'membership'], [/^#\/insight\?(?!k=room)/, 'stats'], [/^#\/goals\b/, 'goals'], [/^#\/mall\b/, 'shopmall'], [/^#\/goods\b/, 'goodsshop'], [/^#\/gifts\b/, 'talkgift'], [/^#\/gift-shop\b/, 'giftshop'],
  [/^#\/auction2\b/, 'auction2'],
  [/^#\/live\b/, 'live'], [/^#\/game\b/, 'auction'], [/^#\/(memory|shoot|quiz|easy)\b/, 'mini'], [/^#\/trivia\b/, 'quiz'],
  [/^#\/video(s|-ads)\b/, 'video'], [/^#\/(roulette|jackpot|fortune|lotto|farm|raffle)\b/, 'fun'], [/^#\/arcade\b/, 'arcade'], [/^#\/badges\b/, 'badges'], [/^#\/events\b/, 'events'], [/^#\/(exchange|wallet)\b/, 'exchange'],
  [/^#\/missions\b/, 'missions'], [/^#\/ranking\/board\b/, 'boardrank'], [/^#\/ranking\b/, 'ranking'], [/^#\/invite\b/, 'invite'], [/^#\/stamps\b/, 'stamps'], [/^#\/(health|steps)\b/, 'health'], [/^#\/inbox\b/, 'inbox'],
  [/^#\/deals\b/, 'deals'], [/^#\/donate\b/, 'donate'], [/^#\/ai\b/, 'aichat'], [/^#\/work\b/, 'work'], [/^#\/(club|board)\b/, 'community'], [/^#\/story\b/, 'story'], [/^#\/market-talk\b/, 'market'], [/^#\/cards\b/, 'cards'],
  [/^#\/favorites\b/, 'favorites'], [/^#\/perks\b/, 'perks'],
];
/** 총괄 관리자가 "톡만 열기"를 켰을 때. 메뉴를 숨기는 용도이고, 권한은 서버가 따로 확인한다 */
const ONLY = 'kkb-only', TALK_ROUTE = /^#\/(talk|friends|join|me|menu|my-info|notices|help|talk-admin|pc-login|security|profile|interests|simple|theme|tools|card|calendar|clock|calc|weather|anniv|memo|travel|insight|garden|plants|diary|manito|off)\b/, KEEP: readonly Feature[] = ['translate', 'aichat', 'aiSummary', 'emoticon'];
let only = false; try { only = TALK && localStorage.getItem(ONLY) === '1'; } catch { /* 저장소를 쓸 수 없는 환경 */ }
export const talkOnly = () => only;
export function setTalkOnly(on: boolean) { only = TALK && on; document.documentElement.classList.toggle('only-talk', only); try { localStorage.setItem(ONLY, on ? '1' : ''); } catch { /* 다음에 다시 받는다 */ } }
setTalkOnly(only);
let flags: Partial<Record<Feature, boolean>> = {};
let loaded: Promise<void> | null = null;
/** 한 번만 불러온다. 실패하면 모두 켜진 것으로 보고 다음에 다시 부른다 */
export const loadFeatures = () => (loaded ??= Promise.all([api.features().then((f) => { const { shown: values, ...on } = (f ?? {}) as Partial<Record<Feature, boolean>> & { shown?: unknown }; flags = on; setShown(values); }, () => { loaded = null; }), TALK ? Promise.race([deskInfo().then((d) => { if (d.at) setTalkOnly(d.talkOnly); }), new Promise((ok) => setTimeout(ok, 3000))]) : null]).then(() => {}));
/** 서버가 켰다고 답할 때만 여는 기능 */
const OPT_IN: readonly Feature[] = ['talkverify', 'mallrich', 'photoblocks', 'pointmini', 'boardrank', 'surveyplus', 'cardduel', 'boardplay', 'shopstamps', 'goodsshop', 'giftshop', 'referralcash', 'adtarget', 'shoptalk', 'stats', 'regulars', 'membership', 'referral2', 'lineads', 'shopdocs', 'welcome', 'shopdeals', 'shopqr', 'slots', 'shopreviews', 'mehome', 'liveauction', 'pay', 'goals', 'auction2', 'shopmall', 'shoporders', 'talkgift', 'envelope', 'emoticon', 'donate', 'deals', 'activity', 'apppoints', 'todaypoints', 'ranks']; // ranks: 활동 계급(법 확인 전까지 꺼 둠)
export const featureOn = (f: Feature) => only && !KEEP.includes(f) ? false : OPT_IN.includes(f) ? flags[f] === true : flags[f] !== false;
export const routeFeature = (route: string) => ROUTES.find(([re]) => re.test(route))?.[1];
export const routeOn = (route: string) => { if (only && !TALK_ROUTE.test(route)) return false; const f = routeFeature(route); return !f || featureOn(f); };

/** 꺼진 기능으로 가는 링크·카드를 숨긴다 */
export function hideOff(root: ParentNode) {
  for (const a of root.querySelectorAll<HTMLAnchorElement>('a[href^="#/"]')) if (!routeOn(a.getAttribute('href')!)) (a.closest('.row, [data-feature-card]') ?? a).setAttribute('hidden', '');
  for (const el of root.querySelectorAll<HTMLElement>('[data-feature]')) if (!featureOn(el.dataset.feature as Feature)) el.hidden = true;
  if (only) for (const el of root.querySelectorAll<HTMLElement>('.me__links > section')) el.hidden = !el.querySelector('a:not([hidden])');
}

/** 앱(WebView) 밖, 일반 웹 브라우저에서만 관리자 링크를 보인다 */
export const showAdminLink = () => !inApp() && !/\bwv\b|; ?wv\)|KakkabaApp/i.test(navigator.userAgent);
