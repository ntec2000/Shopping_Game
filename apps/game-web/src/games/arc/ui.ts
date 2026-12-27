/**
 * 오락실 3종이 같이 쓰는 화면 조각: 시작 안내, 그림, 숫자 줄.
 * 가만히 두기만 해도 끝나는 게임이라, 조금도 하지 않은 판은 c.end의 세 번째 값(judged)을 참으로 넘겨 활동 포인트를 신청하지 않는다.
 */
import './arc.css';
import { h, tr } from '../../ui/dom.ts';
import { btn, type GameCtx } from '../kit.ts';

/** 게임 그림 (Microsoft Fluent Emoji 3D, MIT — public/arcade/LICENSE.txt) */
export const pic = (name: string, size = 64, cls = '') => h('img', { class: cls, src: `./arcade/${name}.webp`, alt: '', width: size, height: size, decoding: 'async', draggable: 'false' });

export function intro(c: GameCtx, art: HTMLElement, how: string[], start: () => void) {
  const go = btn('시작', 'btn btn--block btn--lg', () => { c.sfx('tap'); start(); c.stage.scrollIntoView({ block: 'start' }); });
  c.stage.replaceChildren(h('div', { class: 'pm-intro' }, art, h('ul', {}, ...how.map((t) => h('li', {}, t))), go));
}
/** 위쪽 숫자 줄. 바뀐 값만 다시 쓴다 */
export function board(names: string[]) {
  const vals = names.map(() => h('b', {})), el = h('div', { class: 'gx-hud num' }, ...names.map((n, i) => h('span', {}, n, ' ', vals[i]!)));
  return { el, set(...v: (string | number)[]) { v.forEach((x, i) => { const s = String(x); if (vals[i]!.textContent !== s) vals[i]!.textContent = s; }); } };
}
/** 판 맨 위에 잠깐 뜨는 한마디. 아래쪽 단추를 가리지 않는다 */
export function caller(c: GameCtx) {
  const el = h('p', { class: 'ark-say', role: 'status' }); let timer = 0; c.onDispose(() => clearTimeout(timer));
  return { el, say(text: string) { el.textContent = tr(text); clearTimeout(timer); timer = window.setTimeout(() => { el.textContent = ''; }, 1600); } };
}
