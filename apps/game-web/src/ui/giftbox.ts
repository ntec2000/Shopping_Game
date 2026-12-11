// Lucian UX/UI Prompt #342 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#342
// 선물 상자: 누르면 상자가 흔들리다 뚜껑이 튀어 오르고, 안에서 오늘의 포인트가 떠오른다.
import { fmtNum, h, prefersReducedMotion } from './dom.ts';

export function giftBox() {
  const amount = h('span', { class: 'u342-amt num', 'aria-live': 'polite' });
  const el = h('div', { class: 'u342' },
    h('div', { class: 'u342-glow', 'aria-hidden': 'true' }),
    amount,
    h('div', { class: 'u342-lid', 'aria-hidden': 'true' }, h('i', {})),
    h('div', { class: 'u342-box', 'aria-hidden': 'true' }, h('i', {}), h('img', { src: './kkakkaba-symbol.svg', alt: '' })));
  async function open(prize: number) {
    if (!prefersReducedMotion()) {
      await el.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-6deg)' }, { transform: 'rotate(6deg)' }, { transform: 'rotate(-4deg)' }, { transform: 'rotate(3deg)' }, { transform: 'rotate(0)' }],
        { duration: 700, easing: 'ease-in-out' }).finished;
    }
    amount.textContent = `+${fmtNum(prize)}P`;
    el.classList.add('is-open');
  }
  function shown(prize: number) { amount.textContent = `+${fmtNum(prize)}P`; el.classList.add('is-open'); }
  return { el, open, shown };
}
