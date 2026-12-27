import { ink } from './ink.ts';

/** 옆으로 넘기는 줄(탭, 거르기 단추): 더 있으면 끝을 흐리게 하고, 지금 고른 칸을 보이는 곳으로 옮긴다. 화면마다 따로 손대지 않는다 */
const seen = new WeakSet<Element>();
const PICKED = '[aria-current="page"], [aria-pressed="true"], [aria-selected="true"]';

function mark(el: HTMLElement) {
  const more = el.scrollWidth - el.clientWidth > 4;
  el.classList.toggle('sx', more);
  if (!more) return;
  el.classList.toggle('sx-start', el.scrollLeft > 4);
  el.classList.toggle('sx-end', el.scrollLeft + el.clientWidth >= el.scrollWidth - 4);
  if (seen.has(el)) return;
  seen.add(el); el.addEventListener('scroll', () => mark(el), { passive: true });
  const pick = el.querySelector<HTMLElement>(PICKED); // 처음 그릴 때 한 번만: 사람이 넘긴 자리를 다시 옮기지 않는다
  if (pick && (pick.offsetLeft + pick.offsetWidth > el.clientWidth || pick.offsetLeft < el.scrollLeft)) el.scrollLeft = pick.offsetLeft - (el.clientWidth - pick.offsetWidth) / 2;
}

function scan(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('.talk-start--top, .talk-filters').forEach(ink);
  for (const el of root.querySelectorAll<HTMLElement>('nav, [role="tablist"], [class*="tabs"], [class*="filters"], [class*="chips"], [class*="bar"]')) {
    const ox = getComputedStyle(el).overflowX; if (ox === 'auto' || ox === 'scroll') mark(el);
  }
}

let watching: MutationObserver | null = null;
export function watchScrollRows(root: HTMLElement) {
  scan(root);
  if (watching) return;
  let q = false;
  watching = new MutationObserver(() => { if (q) return; q = true; requestAnimationFrame(() => { q = false; scan(root); }); });
  watching.observe(root, { childList: true, subtree: true });
  addEventListener('resize', () => scan(root), { passive: true });
}
