import { h } from './dom.ts';

/** 정답·보상 순간의 작은 입자 터짐 (CSS 애니메이션, 끝나면 지움) */
export function burst(target: HTMLElement, n = 10) {
  const box = h('span', { class: 'burst', 'aria-hidden': 'true' });
  for (let i = 0; i < n; i++) {
    const p = h('i', {});
    const a = (i / n) * Math.PI * 2, d = 36 + (i % 3) * 18;
    p.style.setProperty('--x', `${Math.cos(a) * d}px`);
    p.style.setProperty('--y', `${Math.sin(a) * d}px`);
    p.style.setProperty('--c', i % 2 ? 'var(--mint)' : 'var(--purple)');
    box.append(p);
  }
  target.append(box);
  setTimeout(() => box.remove(), 800);
}
