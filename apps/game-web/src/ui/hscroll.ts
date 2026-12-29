/** PC: 옆으로 넘기는 줄을 마우스로 넘긴다. 줄에 올리면 양 끝에 화살표가 나오고, 잡고 끌어도 넘어간다. 앱 전체에 한 번만 건다(손가락은 원래대로) */
import { h } from './dom.ts';
import { icBack } from './icons.ts';
const SKIP = 'input, textarea, select, [contenteditable], canvas, pre, table';
function rowAt(t: EventTarget | null): HTMLElement | null {
  for (let e = t instanceof Element ? t : null; e && e !== document.body; e = e.parentElement)
    if (e instanceof HTMLElement && e.scrollWidth - e.clientWidth > 4 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return e;
  return null;
}
export function startRows() {
  let row: HTMLElement | null = null, drag: { el: HTMLElement; x: number; left: number; moved: boolean } | null = null;
  const go = (d: number) => row?.scrollBy({ left: d * row.clientWidth * .8, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  const btn = (d: number) => { const b = h('button', { type: 'button', class: `hs-go hs-go--${d < 0 ? 'l' : 'r'}`, tabindex: '-1', 'aria-hidden': 'true', hidden: true }, icBack()); b.addEventListener('click', () => go(d)); return b; };
  const prev = btn(-1), next = btn(1);
  const paint = () => {
    if (row && !row.isConnected) row = null;
    const b = row?.getBoundingClientRect(), max = row ? row.scrollWidth - row.clientWidth : 0;
    const at = !row ? 0 : getComputedStyle(row).direction === 'rtl' ? max + row.scrollLeft : row.scrollLeft; // 왼쪽 끝에서 잰 자리(아랍어는 scrollLeft가 0에서 음수로 간다)
    prev.hidden = !row || at < 4; next.hidden = !row || at > max - 4; if (!b) return;
    const l = Math.max(0, b.left), r = Math.min(innerWidth, b.right), y = b.top + b.height / 2 - 18;
    for (const [el, x] of [[prev, l + 4], [next, r - 40]] as const) { el.style.left = `${x}px`; el.style.top = `${y}px`; }
  };
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse' || drag || prev.contains(e.target as Node) || next.contains(e.target as Node)) return;
    const r = rowAt(e.target); if (r === row) return; row = r;
    const home = (r?.closest('dialog') ?? document.body); if (r && prev.parentElement !== home) home.append(prev, next); paint();
  });
  document.addEventListener('scroll', paint, { capture: true, passive: true }); addEventListener('resize', paint);
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button || (e.target as Element).closest(SKIP)) return;
    const el = rowAt(e.target); if (el) drag = { el, x: e.clientX, left: el.scrollLeft, moved: false };
  });
  document.addEventListener('pointermove', (e) => {
    if (!drag) return; const d = e.clientX - drag.x; if (!drag.moved && Math.abs(d) < 6) return;
    if (!drag.moved) { drag.moved = true; drag.el.classList.add('is-drag'); } drag.el.scrollLeft = drag.left - d;
  });
  const end = () => { if (!drag) return; const { el, moved } = drag; drag = null; if (!moved) return; el.classList.remove('is-drag');
    const stop = (c: Event) => { c.preventDefault(); c.stopPropagation(); }; addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => removeEventListener('click', stop, true)); }; // 끌고 놓은 자리의 단추가 눌리지 않게
  addEventListener('pointerup', end); addEventListener('pointercancel', end);
  document.addEventListener('dragstart', (e) => { if (drag) e.preventDefault(); }); // 그림과 링크가 딸려 나오지 않게
}
