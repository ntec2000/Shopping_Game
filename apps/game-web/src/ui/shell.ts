import { api } from '../api/index.ts';
import { closeOrBack } from '../bridge.ts';
import { fmtNum, h } from './dom.ts';
import { icBack, icGame, icHome, icList, icPlay } from './icons.ts';

export interface Page { el: HTMLElement; dispose?: () => void; title?: string; immersive?: boolean }

const pointPill = h('a', { class: 'pill num', href: '#/history', 'aria-label': '내 포인트 내역 보기' });
export async function refreshPoints(points?: number) {
  const v = points ?? (await api.summary().catch(() => null))?.points;
  pointPill.replaceChildren(h('span', { class: 'coin', 'aria-hidden': 'true' }, 'P'), v === undefined ? '-' : fmtNum(v));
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
      const cur = href === '#/' ? route === '#/' : href === '#/play' ? /^#\/(play|game|memory|shoot|quiz|stores?)\b/.test(route) : route.startsWith(href);
      return h('a', { href, 'aria-current': cur ? 'page' : undefined }, ic(), label);
    }));
  const main = h('main', { class: 'main', id: 'main' }, page.el);
  root.replaceChildren(h('div', { class: 'app' }, top, main, tabs));
  void refreshPoints();
}
