/** 그림 크게 보기: 두 손가락 벌리기, 두 번 누르기, 크게·작게 단추, 끌어서 옮기기, 옆으로 넘기기, 아래로 내려 닫기 */
import './zoom.css';
import { h, set } from './dom.ts';
import { icClose } from './icons.ts';
import { lucide, type LucideName } from './lucide.ts';
import { openModal } from './modal.ts';
import { flyIn, flyOut } from './turn.ts';
import { fence, pinch, MAX, type Spot } from './zoom-math.ts';

type Pt = { clientX: number; clientY: number };
/** stage 안의 그림 하나를 키우고 옮긴다. show로 그림을 바꾸면 처음 크기로 돌아간다 */
export function zoomable(stage: HTMLElement, on: { swipe?: (n: 1 | -1) => void; down?: () => void; change?: (scale: number) => void } = {}) {
  let el: HTMLElement | null = null, v: Spot = { s: 1, x: 0, y: 0 }, from: { v: Spot; a: { x: number; y: number }; far: number; many: number } | null = null, tap = { t: 0, x: 0, y: 0 }, begin = { t: 0, x: 0, y: 0 }, moved = false;
  stage.classList.add('zm-stage');
  const at = (p: Pt) => { const b = stage.getBoundingClientRect(); return { x: p.clientX - b.left - b.width / 2, y: p.clientY - b.top - b.height / 2 }; };
  const put = (next: Spot, soft = false) => { v = next; if (!el) return; el.style.transition = soft ? 'transform .2s cubic-bezier(.23, 1, .32, 1)' : 'none'; el.style.transform = `translate3d(${v.x}px, ${v.y}px, 0) scale(${v.s})`; on.change?.(v.s); };
  const rest = (n: Spot) => fence(n, el?.offsetWidth ?? 0, el?.offsetHeight ?? 0, stage.clientWidth, stage.clientHeight);
  const mid = (l: readonly Pt[]) => { const p = l.map(at); return l.length > 1 ? { a: { x: (p[0]!.x + p[1]!.x) / 2, y: (p[0]!.y + p[1]!.y) / 2 }, far: Math.hypot(p[0]!.x - p[1]!.x, p[0]!.y - p[1]!.y) || 1 } : { a: p[0]!, far: 1 }; };
  const start = (l: readonly Pt[]) => { from = { v, ...mid(l), many: Math.min(2, l.length) }; };
  const move = (l: readonly Pt[]) => {
    if (!from || Math.min(2, l.length) !== from.many) start(l); const m = mid(l), f = from!;
    if (Math.hypot(m.a.x - begin.x, m.a.y - begin.y) > 8) moved = true;
    if (f.many > 1) { moved = true; put(pinch(f.v, f.a, m.a, m.far / f.far)); } else if (f.v.s > 1.01) put({ s: f.v.s, x: f.v.x + m.a.x - f.a.x, y: f.v.y + m.a.y - f.a.y }); else put({ s: 1, x: m.a.x - f.a.x, y: on.down ? Math.max(0, m.a.y - f.a.y) : 0 });
  };
  const zoomTo = (s: number, p = { x: 0, y: 0 }) => put(rest(pinch(v, p, p, s / v.s)), true);
  const end = (p: Pt | null, multi: boolean) => {
    const { s, x, y } = v; from = null; const q = p ? at(p) : { x: 0, y: 0 };
    if (!moved && p) { const now = Date.now(); if (now - tap.t < 320 && Math.hypot(q.x - tap.x, q.y - tap.y) < 32) { tap.t = 0; if (v.s > 1.01) put({ s: 1, x: 0, y: 0 }, true); else zoomTo(2.5, q); } else tap = { t: now, ...q }; return; }
    if (!multi && s <= 1.01) { if (on.down && y > 110 && y > Math.abs(x)) { on.down(); return; } if (on.swipe && Math.abs(x) > 50 && Math.abs(x) > y) { on.swipe(x < 0 ? 1 : -1); return; } }
    put(rest(v), true);
  };
  let multi = false;
  const feed = (e: TouchEvent) => {
    const l = [...e.touches]; if (e.type === 'touchstart') { if (l.length === 1) { moved = false; multi = false; begin = { t: Date.now(), ...at(l[0]!) }; } else multi = true; start(l); }
    else if (e.type === 'touchmove') { if (l.length) move(l); }
    else if (l.length) start(l); else end(e.changedTouches[0] ?? null, multi);
  };
  stage.addEventListener('touchstart', feed, { passive: true }); stage.addEventListener('touchmove', (e) => { e.preventDefault(); feed(e); }, { passive: false }); stage.addEventListener('touchend', feed); stage.addEventListener('touchcancel', feed);
  // 마우스: 두 번 누르기, 바퀴, 끌기
  stage.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' || e.button) return; e.preventDefault(); stage.setPointerCapture(e.pointerId); moved = false; multi = false; begin = { t: Date.now(), ...at(e) }; start([e]); });
  stage.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && from) move([e]); }); stage.addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse' && from) end(e, false); });
  stage.addEventListener('wheel', (e) => { e.preventDefault(); const p = at(e); put(rest(pinch(v, p, p, Math.exp(-e.deltaY / 400)))); }, { passive: false });
  return { feed, show: (next: HTMLElement) => { el = next; next.classList.add('zm-pic'); next.draggable = false; set(stage, next); put({ s: 1, x: 0, y: 0 }); }, step: (n: 1 | -1) => zoomTo(Math.max(1, Math.min(MAX, n > 0 ? v.s * 1.6 : v.s / 1.6))), big: () => v.s > 1.01 };
}

export const zoomBtn = (name: LucideName, label: string, run: () => unknown) => h('button', { type: 'button', class: 'zm-ic', 'aria-label': label, onclick: () => void run() }, lucide(name));
/** 검은 바탕 전체 화면. 위에 닫기와 크게·작게, 아래에 하는 일. from은 지금 보는 사진의 작은 사진(있으면 거기서 자라고 거기로 돌아간다). 그림을 넣은 뒤 come을 부른다 */
export function zoomPage(label: string, title: HTMLElement | null, foot: HTMLElement | null, on: { swipe?: (n: 1 | -1) => void; onClose?: () => void; from?: () => HTMLImageElement | null } = {}) {
  let land = () => {}; const stage = h('div', { class: 'zm-view' }), z = zoomable(stage, { swipe: on.swipe, down: () => m.close(), change: (s) => { less.disabled = s <= 1.01; more.disabled = s >= MAX - .01; } });
  const less = zoomBtn('zoom-out', '작게', () => z.step(-1)), more = zoomBtn('zoom-in', '크게', () => z.step(1)); less.disabled = true;
  const m = openModal(h('div', { class: 'zm' }, h('div', { class: 'zm-top' }, h('button', { type: 'button', class: 'zm-ic', 'aria-label': '닫기', onclick: () => m.close() }, icClose()), title ?? h('span', {}), less, more), stage, foot), { label, onClose: () => { land(); flyOut(on.from?.() ?? null, stage); on.onClose?.(); } });
  m.box.parentElement!.classList.add('mdl--zoom'); return { ...z, stage, close: m.close, come: () => { land = flyIn(on.from?.() ?? null, stage); } };
}
/** 화면에 보이던 그림 하나를 크게 */
export function openPicture(src: string, alt = '', from: HTMLImageElement | null = null) { const p = zoomPage('그림 크게 보기', null, null, { from: () => from }), img = h('img', { src, alt }); p.show(img); p.come(); return p; }
