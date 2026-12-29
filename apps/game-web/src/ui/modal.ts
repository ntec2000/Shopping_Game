import { h, prefersReducedMotion } from './dom.ts';
import { holdBack } from './back.ts';

/** 공용 팝업: 뒤 화면 가림, Esc·바깥·아래 X로 닫기. 열려 있는 동안 document에 'kkb-modal' 이벤트(open/close)를 보낸다 (게임 일시정지용) */
export function openModal(content: HTMLElement, opts: { label: string; onClose?: () => void; closable?: boolean } ): { close: () => void; box: HTMLElement } {
  const prev = document.activeElement as HTMLElement | null;
  const x = h('button', { class: 'mdl__x', type: 'button', 'aria-label': '닫기' }, '✕'); // 창 안 오른쪽 위에 둔다 (글과 겹치지 않게 제목 줄 높이만큼)
  const box = h('div', { class: 'mdl__box', role: 'dialog', 'aria-modal': 'true', 'aria-label': opts.label, tabindex: '-1' }, opts.closable === false ? null : x, content);
  const root = h('div', { class: opts.closable === false ? 'mdl mdl--hold' : 'mdl' }, box);
  let done = false;
  const close = () => {
    if (done) return; done = true; off();
    root.classList.add('is-out'); document.removeEventListener('keydown', key); document.removeEventListener('click', nav, true); window.removeEventListener('hashchange', close);
    setTimeout(() => root.remove(), 180);
    document.dispatchEvent(new CustomEvent('kkb-modal', { detail: 'close' }));
    opts.onClose?.(); prev?.focus?.();
  };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && opts.closable !== false && [...document.querySelectorAll('.mdl:not(.is-out)')].at(-1) === root) close(); }; // 창이 겹치면 맨 위 것만
  /** Tab으로 창 밖의 가려진 화면에 가지 않게, 끝에서 처음으로 돈다 */
  const trap = (e: KeyboardEvent) => {
    if (e.key !== 'Tab') return;
    const all = [...box.querySelectorAll<HTMLElement>('a[href],button,input,select,textarea,summary,iframe,video[controls],[contenteditable=true],[tabindex]:not([tabindex="-1"])')].filter((v) => !v.matches(':disabled') && v.tabIndex >= 0 && v.getClientRects().length > 0), first = all[0], last = all.at(-1), now = document.activeElement;
    if (!first || !last) { e.preventDefault(); box.focus(); } else if (e.shiftKey ? now === first || now === box : now === last) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
  };
  root.addEventListener('keydown', trap);
  x.addEventListener('click', close);
  root.addEventListener('click', (e) => { if (e.target === root && opts.closable !== false) close(); });
  document.addEventListener('keydown', key);
  // 닫을 수 있는 창은 아래 메뉴를 가리지 않는다: 메뉴를 누르면 창을 닫고 그 화면으로 간다
  const nav = (e: Event) => { if (opts.closable !== false && (e.target as Element | null)?.closest?.('.tabbar')) close(); };
  document.addEventListener('click', nav, true);
  window.addEventListener('hashchange', close); // 다른 화면으로 가면 닫힘
  document.body.append(root); const off = holdBack(close, opts.closable !== false);
  document.dispatchEvent(new CustomEvent('kkb-modal', { detail: 'open' }));
  requestAnimationFrame(() => box.focus());
  if (opts.closable !== false) pullDown(box, close);
  return { close, box };
}
/** 아래에서 올라온 창의 손잡이(맨 위 48px)를 끌어 내려 닫는다. 조금 내리다 놓으면 제자리로 돌아간다 */
function pullDown(box: HTMLElement, close: () => void) {
  let from = 0, at = 0, dy = 0, on = false;
  box.addEventListener('touchstart', (e) => {
    const t = e.touches[0]!; dy = 0; from = t.clientY; at = e.timeStamp;
    on = e.touches.length === 1 && box.scrollTop <= 0 && innerWidth < 768 && from - box.getBoundingClientRect().top < 48 && !(e.target as Element).closest('button, a, input, select, textarea, canvas, [contenteditable]');
  }, { passive: true });
  box.addEventListener('touchmove', (e) => { if (!on || e.touches.length > 1) return; if (e.cancelable) e.preventDefault(); dy = Math.max(0, e.touches[0]!.clientY - from); box.style.transform = `translateY(${dy}px)`; }, { passive: false });
  const end = (ok: boolean, ms = 0) => {
    if (!on) return; on = false; if (ok && (dy > 110 || dy > 24 && dy / ms > .6)) { close(); return; }
    box.style.transform = ''; if (dy && !prefersReducedMotion()) box.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.22,1,.36,1)' });
  };
  box.addEventListener('touchend', (e) => end(true, e.timeStamp - at)); box.addEventListener('touchcancel', () => end(false));
}
/** 팝업이 하나라도 열려 있나 */
export const modalOpen = () => !!document.querySelector('.mdl:not(.is-out), .deck:not(.is-out)');
