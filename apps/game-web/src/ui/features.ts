import { api, type Feature } from '../api/index.ts';
import { inApp } from '../bridge.ts';

/** 화면 경로 → 기능 (관리자가 끄면 메뉴를 숨기고 들어와도 안내만 보여 줌) */
const ROUTES: [RegExp, Feature][] = [
  [/^#\/goals\b/, 'goals'], [/^#\/mall\b/, 'shopmall'], [/^#\/gifts\b/, 'talkgift'],
  [/^#\/auction2\b/, 'auction2'],
  [/^#\/live\b/, 'live'], [/^#\/game\b/, 'auction'], [/^#\/(memory|shoot|quiz|easy)\b/, 'mini'], [/^#\/trivia\b/, 'quiz'],
  [/^#\/videos\b/, 'video'], [/^#\/(roulette|jackpot|fortune|lotto|farm|raffle)\b/, 'fun'], [/^#\/arcade\b/, 'arcade'], [/^#\/badges\b/, 'badges'], [/^#\/events\b/, 'events'], [/^#\/(exchange|wallet)\b/, 'exchange'],
  [/^#\/missions\b/, 'missions'], [/^#\/ranking\b/, 'ranking'], [/^#\/invite\b/, 'invite'], [/^#\/stamps\b/, 'stamps'], [/^#\/health\b/, 'health'], [/^#\/inbox\b/, 'inbox'],
  [/^#\/deals\b/, 'deals'], [/^#\/emoticons\b/, 'emoticon'], [/^#\/donate\b/, 'donate'], [/^#\/ai\b/, 'aichat'], [/^#\/work\b/, 'work'], [/^#\/(club|board)\b/, 'community'], [/^#\/story\b/, 'story'], [/^#\/market-talk\b/, 'market'], [/^#\/cards\b/, 'cards'],
  [/^#\/favorites\b/, 'favorites'], [/^#\/perks\b/, 'perks'],
];
let flags: Partial<Record<Feature, boolean>> = {};
let loaded: Promise<void> | null = null;
/** 한 번만 불러온다. 실패하면 모두 켜진 것으로 보고 다음에 다시 부른다 */
export const loadFeatures = () => (loaded ??= api.features().then((f) => { flags = f ?? {}; }, () => { loaded = null; }));
/** 서버가 켰다고 답할 때만 여는 기능 */
const OPT_IN: readonly Feature[] = ['goals', 'auction2', 'shopmall', 'talkgift', 'envelope', 'emoticon', 'donate', 'deals', 'activity', 'apppoints'];
export const featureOn = (f: Feature) => OPT_IN.includes(f) ? flags[f] === true : flags[f] !== false;
export const routeFeature = (route: string) => ROUTES.find(([re]) => re.test(route))?.[1];
export const routeOn = (route: string) => { const f = routeFeature(route); return !f || featureOn(f); };

/** 꺼진 기능으로 가는 링크·카드를 숨긴다 */
export function hideOff(root: ParentNode) {
  for (const a of root.querySelectorAll<HTMLAnchorElement>('a[href^="#/"]')) if (!routeOn(a.getAttribute('href')!)) (a.closest('.row, [data-feature-card]') ?? a).setAttribute('hidden', '');
  for (const el of root.querySelectorAll<HTMLElement>('[data-feature]')) if (!featureOn(el.dataset.feature as Feature)) el.hidden = true;
}

/** 앱(WebView) 밖, 일반 웹 브라우저에서만 관리자 링크를 보인다 */
export const showAdminLink = () => !inApp() && !/\bwv\b|; ?wv\)|KakkabaApp/i.test(navigator.userAgent);
