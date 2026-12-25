/** 통계 화면의 움직임 두 가지. 규칙은 docs/움직임_규칙.md. '동작 줄이기'와 쉬운 화면에서는 둘 다 하지 않는다 */
import { prefersReducedMotion, raw, set } from '../ui/dom.ts';

const MS = 400, done = new Set<string>();
const calm = () => prefersReducedMotion() || document.documentElement.classList.contains('big-ui');
/** t(0~1)일 때 보일 수. 처음에 빠르고 끝에서 느려지며, 1이면 언제나 진짜 값 */
export const at = (n: number, t: number) => t >= 1 ? n : Math.round(n * (1 - (1 - Math.max(0, t)) ** 3));

/** 큰 숫자가 0에서 한 번 올라간다. 같은 화면(key)에서는 앱을 연 뒤 처음 한 번만. el에는 진짜 값이 이미 적혀 있어야 한다 */
export function rise(el: HTMLElement, key: string, n: number, show: (n: number) => string): HTMLElement {
  if (done.has(key) || n < 10 || calm() || document.visibilityState !== 'visible') return el;
  done.add(key);
  const put = (v: number) => set(el, raw(show(v))), from = performance.now(), end = setTimeout(() => put(n), MS + 200); // 화면이 가려져 그리기가 멈춰도 진짜 값으로 끝난다
  const step = (now: number) => { const t = (now - from) / MS; if (t >= 1) { clearTimeout(end); put(n); return; } put(at(n, t)); requestAnimationFrame(step); };
  put(0); requestAnimationFrame(step);
  return el;
}

/** 탭이나 기간을 바꾼 뒤 새 내용이 0.16초에 걸쳐 또렷해진다 */
export function settle(box: Element) { if (!calm()) for (const x of box.children) x.animate([{ opacity: .4 }, { opacity: 1 }], { duration: 160, easing: 'ease' }); }
