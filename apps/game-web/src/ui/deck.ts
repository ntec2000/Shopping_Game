// Lucian UX/UI Prompt #053 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#053
// 카드 더미: 공지·광고 카드가 겹쳐 쌓여 있고, 맨 위 카드를 옆으로 밀거나 버튼으로 넘기면 다음 카드가 올라온다.
import { h, prefersReducedMotion, tr } from './dom.ts';
import { icClose } from './icons.ts';
import { holdBack } from './back.ts';

export interface DeckCard { label: string; title: string; body: string; href?: string; cta?: string }

export function cardDeck(cards: DeckCard[], opts: { onClose?: (hideToday: boolean) => void } = {}) {
  let i = 0;
  const prevFocus = document.activeElement as HTMLElement | null;
  const hide = h('input', { type: 'checkbox', id: 'deck-hide' });
  const count = h('span', { class: 'deck__count num', 'aria-live': 'polite' });
  const stack = h('div', { class: 'deck__stack' });
  const prev = h('button', { class: 'btn btn--line', type: 'button', onclick: () => go(-1) }, '이전');
  const next = h('button', { class: 'btn', type: 'button', onclick: () => go(1) }, '다음');
  const close = () => {
    off();
    document.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', close);
    dlg.classList.add('is-out');
    setTimeout(() => dlg.remove(), prefersReducedMotion() ? 0 : 220);
    opts.onClose?.(hide.checked);
    prevFocus?.focus?.();
  };
  const dlg = h('div', { class: 'deck', role: 'dialog', 'aria-modal': 'true', 'aria-label': '알림' },
    h('div', { class: 'deck__scrim', onclick: close }),
    h('div', { class: 'deck__panel' },
      h('div', { class: 'deck__top' }, count,
        h('button', { class: 'icon-btn deck__x', type: 'button', 'aria-label': '닫기', onclick: close }, icClose())),
      stack,
      h('div', { class: 'deck__nav' }, prev, next),
      h('label', { class: 'deck__hide', for: 'deck-hide' }, hide, '오늘 그만 보기')));

  const els = cards.map((c, k) => h('article', { class: 'deck__card', 'data-k': k },
    h('span', { class: 'deck__label' }, c.label),
    h('img', { class: 'deck__mark', src: './kkakkaba-symbol.svg', alt: '' }),
    h('h2', {}, c.title),
    h('p', {}, c.body),
    c.href ? h('a', { class: 'btn btn--mint', href: c.href, onclick: close }, c.cta ?? '자세히') : null));
  stack.append(...els);

  function paint() {
    els.forEach((el, k) => {
      const d = k - i; // 0=맨 위, 1·2=뒤에 깔린 카드, 음수=넘긴 카드
      el.dataset.d = String(Math.max(-1, Math.min(3, d)));
      el.setAttribute('aria-hidden', d === 0 ? 'false' : 'true');
      el.inert = d !== 0;
      el.style.transform = '';
    });
    count.textContent = `${i + 1} / ${cards.length}`;
    prev.disabled = i === 0;
    next.textContent = tr(i === cards.length - 1 ? '닫기' : '다음');
  }
  function go(step: number) {
    if (step > 0 && i === cards.length - 1) { close(); return; }
    i = Math.max(0, Math.min(cards.length - 1, i + step)); paint();
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowRight') go(1);
    if (e.key === 'ArrowLeft') go(-1);
  };

  // 맨 위 카드 끌어서 넘기기
  let x0 = 0, dx = 0, drag: HTMLElement | null = null;
  stack.addEventListener('pointerdown', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('.deck__card');
    if (!t || t.dataset.d !== '0' || (e.target as HTMLElement).closest('a,button')) return;
    drag = t; x0 = e.clientX; dx = 0; t.setPointerCapture(e.pointerId); t.classList.add('is-drag');
  });
  stack.addEventListener('pointermove', (e) => {
    if (!drag) return; dx = e.clientX - x0;
    drag.style.transform = `translateX(${dx}px) rotate(${dx / 18}deg)`;
  });
  const end = () => {
    if (!drag) return; drag.classList.remove('is-drag');
    const d = dx; drag = null;
    if (Math.abs(d) > 70) go(d < 0 ? 1 : -1); else paint();
  };
  stack.addEventListener('pointerup', end);
  stack.addEventListener('pointercancel', end);

  document.addEventListener('keydown', onKey); window.addEventListener('hashchange', close); // 다른 화면으로 가면 함께 닫는다
  document.body.append(dlg); const off = holdBack(close);
  paint();
  next.focus();
}
