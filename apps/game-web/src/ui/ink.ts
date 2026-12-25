/** 미끄러지는 탭: 고른 표시(::before)가 앞에 고른 칸에서 지금 칸으로 옮겨 간다. 화면이나 줄이 새로 그려져도 앞 자리를 기억해 이어진다. 모양은 nav.css */
import { prefersReducedMotion } from './dom.ts';

export interface Spot { id: string; left: number; width: number }
const last = new Map<string, Spot>();
/** 옮길 거리와 늘일 비율. 처음이거나 같은 칸이면 움직이지 않는다 */
export function slide(was: Spot | undefined, now: Spot): { x: number; k: number } | null {
  return !was || was.id === now.id || !was.width || !now.width ? null : { x: was.left - now.left, k: was.width / now.width };
}
export function ink(row: HTMLElement) {
  const on = row.querySelector<HTMLElement>('[aria-current=page], [aria-pressed=true]'), first = row.querySelector<HTMLElement>('a, button'); if (!on?.offsetWidth || !first) return;
  const key = first.getAttribute('href') ?? first.dataset.filter ?? '', id = on.getAttribute('href') ?? on.dataset.filter ?? '';
  const now = { id, left: on.getBoundingClientRect().left + row.scrollLeft, width: on.offsetWidth }, go = slide(last.get(key), now); last.set(key, now);
  if (!go || prefersReducedMotion()) return;
  const line = row.matches('.talk-start--top'), opt = { duration: 260, easing: 'cubic-bezier(.22, 1, .36, 1)', pseudoElement: '::before' };
  // 밑줄은 늘려도 모양이 같아 transform만, 둥근 칩은 모서리가 찌그러지지 않게 좌우 자리를 옮긴다
  on.animate(line ? [{ transformOrigin: '0 50%', transform: `translateX(${go.x}px) scaleX(${go.k})` }, { transformOrigin: '0 50%', transform: 'none' }]
    : [{ left: `${go.x}px`, right: `${now.width * (1 - go.k) - go.x}px` }, { left: '0', right: '0' }], opt);
}
