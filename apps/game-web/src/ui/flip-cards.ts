/** 눌러서 뒤집는 카드 줄. 타로와 꿈 카드가 함께 쓴다 */
import { h, tr } from './dom.ts';
import { play } from './sfx.ts';

export interface FlipCard { slot: string; name: string; front: Node[]; cls?: string }
/** onOpen은 한 장씩, onAll은 마지막 장을 뒤집은 뒤 한 번. open이면 처음부터 앞면 */
export function flipCards(cards: readonly FlipCard[], on: { open?: boolean; onOpen: (i: number) => void; onAll: () => void }): HTMLElement {
  let left = cards.length;
  const row = h('div', { class: 'tr-row', 'data-n': cards.length }, ...cards.map((c, i) => {
    const front = h('span', { class: `tr-front ${c.cls ?? ''}`.trim(), 'aria-hidden': 'true' }, ...c.front);
    const card = h('button', { class: 'tr-card', type: 'button', 'aria-label': `${i + 1}번째 카드 뒤집기` }, h('span', { class: 'tr-back', 'aria-hidden': 'true' }, '✦'), front);
    const open = (quiet: boolean) => {
      if (card.classList.contains('is-open')) return;
      card.classList.add('is-open'); card.setAttribute('aria-label', tr(c.name)); card.setAttribute('aria-disabled', 'true');
      if (!quiet) play('flip');
      on.onOpen(i); if (--left === 0) on.onAll();
    };
    card.addEventListener('click', () => open(false)); if (on.open) queueMicrotask(() => open(true));
    return h('div', { class: 'tr-slot' }, card, h('small', {}, c.slot));
  }));
  return row;
}
