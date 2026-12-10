import { api } from '../api/index.ts';
import { closeOrBack } from '../bridge.ts';
import { fmtNum, h, prefersReducedMotion } from './dom.ts';
import { icBack, icGame, icHome, icList, icPlay } from './icons.ts';

export interface Page { el: HTMLElement; dispose?: () => void; title?: string; immersive?: boolean }

const pointPill = h('a', { class: 'pill num', href: '#/history', 'aria-label': '내 포인트 내역 보기' });
const pointNum = h('span', {}, '-');
pointPill.append(h('span', { class: 'coin', 'aria-hidden': 'true' }, 'P'), pointNum);
let shown: number | null = null;
/** 포인트가 늘면 숫자가 올라가며 바뀐다 (줄인 움직임 설정이면 바로 바뀜) */
export async function refreshPoints(points?: number) {
  const v = points ?? (await api.summary().catch(() => null))?.points;
  if (v === undefined) { if (shown === null) pointNum.textContent = '-'; return; }
  const from = shown ?? v; shown = v;
  if (v <= from || prefersReducedMotion()) { pointNum.textContent = fmtNum(v); return; }
  pointPill.classList.remove('is-up'); void pointPill.offsetWidth; pointPill.classList.add('is-up');
  const t0 = performance.now(), dur = 700;
  const step = (t: number) => { const k = Math.min(1, (t - t0) / dur), e = 1 - (1 - k) ** 3;
    pointNum.textContent = fmtNum(Math.round(from + (v - from) * e)); if (k < 1 && shown === v) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

const TABS: [string, string, () => SVGElement][] = [
  ['#/', '리워드', icHome], ['#/play', '게임', icGame], ['#/videos', '영상', icPlay], ['#/history', '내역', icList],
];

export function renderShell(root: HTMLElement, page: Page, route: string) {
  if (page.immersive) { root.replaceChildren(page.el); return; }
  const title = h('div', { class: 'topbar__title' },
    route === '#/' ? h('img', { src: './kkakkaba-wordmark.png', alt: '까까바' }) : null,
    route === '#/' ? '리워드' : page.title ?? '');
  const top = h('header', { class: 'topbar' },
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': '뒤로 가기', onclick: () => closeOrBack() }, icBack()),
    title, pointPill);
  const tabs = h('nav', { class: 'tabbar', 'aria-label': '주요 메뉴' },
    ...TABS.map(([href, label, ic]) => {
      const cur = href === '#/' ? route === '#/' : href === '#/play' ? /^#\/(play|game|memory|shoot|quiz|easy|my-stores|stores?)\b/.test(route) : route.startsWith(href);
      return h('a', { href, 'aria-current': cur ? 'page' : undefined }, ic(), label);
    }));
  const main = h('main', { class: 'main', id: 'main' }, page.el);
  root.replaceChildren(h('div', { class: 'app' }, top, main, tabs));
  void refreshPoints();
}
