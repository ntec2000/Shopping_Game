// Lucian UX/UI Prompt #369 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#369
// 사진 부채: 상품 사진이 부채처럼 겹쳐 펼쳐지고, 누르면 크게 열려 좌우로 넘겨 본다.
import { h } from './dom.ts';
import { icClose } from './icons.ts';
import { holdBack } from './back.ts';
import { growFrom } from './turn.ts';

export interface FanPhoto { art: () => HTMLElement; caption: string; sub?: string }

export function photoFan(photos: FanPhoto[], label = '상품 사진') {
  const n = photos.length;
  const el = h('div', { class: 'fan', role: 'list', 'aria-label': label },
    ...photos.map((p, k) => {
      const b = h('button', { class: 'fan__card', type: 'button', role: 'listitem', 'aria-label': `${p.caption} 크게 보기`, onclick: () => open(k) }, p.art());
      const mid = (n - 1) / 2;
      b.style.setProperty('--r', `${(k - mid) * 9}deg`);
      b.style.setProperty('--x', `${(k - mid) * 34}%`);
      b.style.zIndex = String(10 - Math.abs(Math.round(k - mid)));
      return b;
    }));

  function open(start: number) {
    let i = start;
    const prevFocus = document.activeElement as HTMLElement | null;
    const stage = h('div', { class: 'lightbox__stage' });
    const cap = h('p', { class: 'lightbox__cap' });
    const prev = h('button', { class: 'btn btn--line', type: 'button', onclick: () => go(-1) }, '이전');
    const next = h('button', { class: 'btn btn--line', type: 'button', onclick: () => go(1) }, '다음');
    let shut = false; const close = () => { if (shut) return; shut = true; off(); document.removeEventListener('keydown', onKey); prevFocus?.focus(); box.classList.add('is-out'); void (i === start ? growFrom(el.children[start]!, stage, true) : Promise.resolve()).then(() => box.remove()); };
    const box = h('div', { class: 'lightbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': label },
      h('div', { class: 'lightbox__scrim', onclick: close }),
      h('figure', { class: 'lightbox__fig' },
        h('button', { class: 'icon-btn lightbox__x', type: 'button', 'aria-label': '닫기', onclick: close }, icClose()),
        stage, cap, h('div', { class: 'lightbox__nav' }, prev, next)));
    function go(d: number) { i = (i + d + n) % n; paint(); }
    function paint() {
      const p = photos[i]!;
      stage.replaceChildren(p.art());
      cap.replaceChildren(h('b', {}, p.caption), h('span', { class: 'num' }, p.sub ?? ''), h('small', { class: 'num' }, `${i + 1} / ${n}`));
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); };
    let x0 = 0;
    stage.addEventListener('pointerdown', (e) => { x0 = e.clientX; });
    stage.addEventListener('pointerup', (e) => { const d = e.clientX - x0; if (Math.abs(d) > 50) go(d < 0 ? 1 : -1); });
    document.addEventListener('keydown', onKey);
    document.body.append(box); const off = holdBack(close); paint(); next.focus(); void growFrom(el.children[start]!, stage);
  }
  return el;
}
