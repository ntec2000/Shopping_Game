/** 바깥 영상(유튜브·틱톡)은 허락하기 전에는 부르지 않는다. 고른 것은 이 기기에만 남고 '쿠키 정책'에서 언제든 바꾼다 */
import { h } from './dom.ts';
const KEY = 'kkb-outside';
/** '1' 바깥 영상도 허용, '0' 꼭 필요한 것만, '' 아직 고르지 않음 */
export const outsideChoice = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
export const outsideOk = () => outsideChoice() === '1';
export const setOutside = (ok: boolean) => { try { localStorage.setItem(KEY, ok ? '1' : '0'); } catch { /* 저장소를 쓸 수 없으면 영상마다 다시 묻는다 */ } dispatchEvent(new Event(KEY)); };
/** 허락했으면 바로 make(), 아니면 묻는 칸. 누르면 그 자리에서 바뀐다 */
export function outsideGate(make: () => HTMLElement): HTMLElement {
  if (outsideOk()) return make();
  const go = (always: boolean) => { if (always) setOutside(true); const v = make(); box.replaceWith(v); v.setAttribute('tabindex', '-1'); v.focus(); };
  const box = h('div', { class: 'out-ask', contenteditable: 'false' }, h('p', {}, '누르면 유튜브에 연결돼요. 유튜브가 접속 정보와 쿠키를 쓸 수 있어요.'),
    h('div', {}, h('button', { type: 'button', class: 'btn btn--sm btn--line', onclick: () => go(false) }, '이 영상만 보기'), h('button', { type: 'button', class: 'btn btn--sm btn--line', onclick: () => go(true) }, '앞으로 바로 보기')));
  return box;
}
