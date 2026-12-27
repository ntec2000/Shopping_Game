/**
 * 입체 주사위 그림 (직접 그린 것). 트럼프 카드는 public/cards/ (Adrian Kennard 카드, CC0)를 쓴다.
 */
import { h, tr } from '../ui/dom.ts';
/** 입체 주사위 (1~6). 점은 실제 주사위 배치 */
const DOTS = [[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
export function dieEl(v: number): HTMLElement {
  const el = h('span', { class: 'gx-dice3', role: 'img' });
  setDie(el, v); return el;
}
export function setDie(el: HTMLElement, v: number) {
  el.setAttribute('aria-label', tr(`주사위 ${v}`));
  el.dataset.v = String(v);
  el.replaceChildren(...Array.from({ length: 9 }, (_, i) => h('i', { class: DOTS[v - 1]!.includes(i) ? 'on' : '' })));
}
