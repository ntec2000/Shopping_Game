/**
 * 까까바 앱 받기. kkakkaba.com/member-intro 와 같은 방식이다(2026-12-24 확인).
 * 안드로이드: 앱이 있으면 초대 화면을 바로 열고, 없으면 추천 번호를 실은 플레이스토어로 간다. 그 밖에는 추천 번호를 실은 플레이스토어.
 * 추천 번호를 읽어 추천인으로 넣는 일은 까까바 앱이 한다. 까까바 회원 번호이고, 까까바톡의 추천 코드와는 다르다.
 */
import { h, tr } from './dom.ts';
export const APP_REF = 'CN86319';
const PKG = 'com.pathfinder.kkakkaba', REF = `ref=${APP_REF}`;
export const STORE = `https://play.google.com/store/apps/details?id=${PKG}&referrer=${encodeURIComponent(REF)}`;
const INTENT = `intent://kkakkaba.com/invite?${REF}#Intent;scheme=https;package=${PKG};S.browser_fallback_url=${encodeURIComponent(STORE)};end`;
/** 까까바톡 안드로이드 앱의 창은 intent 주소를 열지 못해 스토어 주소를 쓴다 */
export const appHref = (ua: string, wrapped: boolean) => /android/i.test(ua) && !wrapped ? INTENT : STORE;
export function appLink(cls: string, ...kids: (Node | string)[]): HTMLElement {
  const href = appHref(navigator.userAgent, 'KkbApp' in window);
  return h('a', { class: cls, href, ...(href === STORE && { target: '_blank', rel: 'noopener noreferrer' }) }, ...kids);
}
/** 화면 아래에 놓는 한 줄. 누구의 추천으로 이어지는지도 함께 보인다 */
export const appRow = () => appLink('kkapp', h('img', { src: './kkakkaba-symbol.svg', alt: '' }),
  h('span', {}, h('b', {}, '까까바 앱 받기'), h('small', {}, tr('동네 가게 할인을 받아요 · 추천 번호 {0}').replace('{0}', APP_REF))), h('i', { class: 'go', 'aria-hidden': 'true' }));
