/** 화면 위에 천천히 떨어지는 효과. 움직임 줄이기를 켠 기기에서는 멈춘 그림만 보인다 */
import { h } from '../ui/dom.ts';
import { FX, type FxId } from './look-data.ts';

export function fxLayer(id: FxId | undefined) {
  const el = h('div', { class: 'ph-fx', 'aria-hidden': 'true' }); if (!id) return { el, stop: () => {} };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const runs = Array.from({ length: 14 }, (_, i) => {
    const x = h('span', {}, FX[id][1]), side = i % 2 ? 1 : -1; x.style.left = `${(i * 37 + 11) % 100}%`; x.style.top = still ? `${(i * 53) % 90}%` : '-8%'; x.style.fontSize = `${14 + i % 4 * 5}px`; el.append(x);
    return still ? null : x.animate([{ transform: 'translate(0, 0) rotate(0)' }, { transform: `translate(${side * 40}px, 110vh) rotate(${side * 200}deg)` }], { duration: 7000 + i % 5 * 1700, delay: -i * 900, iterations: Infinity });
  });
  return { el, stop: () => runs.forEach((r) => r?.cancel()) };
}
