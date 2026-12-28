/** 홈의 큰 광고 칸 하나. 여러 광고를 5초마다 돌려 보인다. 손을 대거나 '움직임 줄이기'면 멈춘다 */
import { fmtNum, h, prefersReducedMotion, raw, set, tr } from './dom.ts';

export interface Slide { tag: string; brand: string; title: string; desc: string; href: string; cta: string; pic: Node; /** 보인 수를 세는 광고 */ seen?: (el: HTMLElement) => void }
export function adRotor(list: Slide[]): HTMLElement {
  const box = h('section', { class: 'ly-ad', 'aria-roledescription': 'carousel', 'aria-label': '광고 배너' });
  if (!list.length) { box.hidden = true; return box; }
  const count = h('span', { class: 'num' }), dots = h('span', { class: 'ly-ad__dots' }), body = h('div', {}); let at = 0, hold = false;
  const views = list.map((x, i) => {
    const out = x.href.startsWith('https://');
    const el = h('a', { class: 'ly-ad__in', href: x.href, target: out ? '_blank' : undefined, rel: out ? 'noopener noreferrer' : undefined, 'aria-roledescription': 'slide', 'aria-label': `${i + 1} / ${list.length}: ${tr(x.title)}` },
      h('span', { class: 'ly-ad__k' }, h('i', {}, x.tag), h('b', {}, raw(x.brand))), h('span', { class: 'ly-ad__m' }, h('span', { class: 'ly-ad__p', 'aria-hidden': 'true' }, x.pic), h('span', {}, h('b', {}, raw(tr(x.title))), h('small', {}, raw(tr(x.desc))))), h('span', { class: 'ly-ad__go' }, x.cta));
    x.seen?.(el); return el;
  });
  const go = (n: number) => { at = (n + list.length) % list.length; set(body, views[at]!); count.textContent = `${fmtNum(at + 1)} / ${fmtNum(list.length)}`; [...dots.children].forEach((d, i) => d.setAttribute('aria-pressed', String(i === at))); };
  if (list.length > 1) set(dots, ...list.map((_, i) => h('button', { type: 'button', 'aria-label': tr('{0}번째 광고 보기').replace('{0}', String(i + 1)), onclick: () => go(i) })));
  set(box, body, list.length > 1 ? h('div', { class: 'ly-ad__n' }, count, dots) : null); go(0);
  if (list.length < 2) return box;
  for (const [ev, v] of [['pointerdown', true], ['pointerup', false], ['pointercancel', false], ['pointerleave', false], ['focusout', false]] as const) box.addEventListener(ev, () => { hold = v; });
  box.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hold = true; }); box.addEventListener('focusin', (e) => { if ((e.target as Element).matches(':focus-visible')) hold = true; });
  let x0 = 0; box.addEventListener('touchstart', (e) => { x0 = e.touches[0]!.clientX; }, { passive: true }); box.addEventListener('touchend', (e) => { const d = e.changedTouches[0]!.clientX - x0; if (Math.abs(d) > 40) go(at + (d < 0 ? 1 : -1)); }, { passive: true });
  if (!prefersReducedMotion()) { let was = false; const t = setInterval(() => { if (box.isConnected) was = true; else if (was) { clearInterval(t); return; } if (!hold && was && !document.hidden) go(at + 1); }, 5000); }
  return box;
}
