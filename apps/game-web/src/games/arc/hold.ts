import { h } from '../../ui/dom.ts';
import type { GameCtx } from '../kit.ts';

/** 누르고 있는 동안을 알려 준다. 손가락·마우스·스페이스·엔터가 같다 */
export function hold(c: GameCtx, els: HTMLElement[], down: () => void, up: () => void) {
  let on = false; const start = () => { if (!on) { on = true; down(); } }, stop = () => { if (on) { on = false; up(); } };
  for (const el of els) {
    el.addEventListener('pointerdown', (e) => { if (!e.isPrimary || e.button > 0) return; e.preventDefault(); if (el instanceof HTMLButtonElement) el.focus({ preventScroll: true }); try { el.setPointerCapture(e.pointerId); } catch { /* 없어도 된다 */ } start(); });
    el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop); el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('keydown', (e) => { if (e.key !== ' ' && e.key !== 'Enter') return; e.preventDefault(); if (!e.repeat) start(); });
    el.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); stop(); } }); el.addEventListener('blur', stop);
  }
  window.addEventListener('blur', stop); c.onDispose(() => window.removeEventListener('blur', stop));
}
export const big = (text: string, cls = 'btn btn--lg') => h('button', { type: 'button', class: `${cls} gr-big` }, text);
