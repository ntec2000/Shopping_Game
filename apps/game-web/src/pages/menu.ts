/**
 * 전체 메뉴 (#/menu): 카카오톡 "더보기" + 네이버 "전체 서비스" + 쿠팡 "카테고리"를 합친 구성.
 * 위: 검색(초성 가능) → 최근 쓴 메뉴 → 넘겨 보는 광고 → 붙어 다니는 분류 탭 → 분류별 그림 격자. 분류 사이사이 광고.
 * 탭은 스크롤 위치에 맞춰 저절로 바뀐다(Vant Tabs scrollspy 방식).
 */
import { ALL_ITEMS, MENU, findItem, searchMenu, type MenuItem } from '../menu/catalog.ts';
import { readRecent } from '../menu/recent.ts';
import { art } from '../ui/art.ts';
import { adCarousel, adFeed } from '../ui/ads.ts';
import { routeOn } from '../ui/features.ts';
import { h } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';

const tile = (i: MenuItem) => h('a', { class: 'mn-tile', href: i.href },
  h('span', { class: 'mn-tile__ic' }, art(i.art, 30), i.badge ? h('em', { class: `mn-badge mn-badge--${i.badge.toLowerCase()}` }, i.badge) : null),
  h('span', { class: 'mn-tile__n' }, i.name));

export function menuPage(): Page {
  const on = (i: MenuItem) => routeOn(i.href.split('?')[0]!);
  const groups = MENU.map((g) => ({ ...g, items: g.items.filter(on) })).filter((g) => g.items.length);

  // 검색
  const input = h('input', { class: 'mn-search__in', type: 'search', placeholder: '메뉴 찾기 (예: 로또, ㄱㅁ)', 'aria-label': '메뉴 찾기', autocomplete: 'off', enterkeyhint: 'search' });
  const results = h('div', { class: 'mn-results', 'aria-live': 'polite', hidden: true });
  const body = h('div', { class: 'mn-body' });
  input.addEventListener('input', () => {
    const q = input.value.trim();
    body.hidden = !!q; results.hidden = !q;
    if (!q) return;
    const found = searchMenu(q, ALL_ITEMS.filter(on));
    results.replaceChildren(found.length
      ? h('div', { class: 'mn-grid' }, ...found.map(tile))
      : h('p', { class: 'mn-empty' }, `"${q}"에 맞는 메뉴가 없어요`));
  });

  // 최근 쓴 메뉴 (가로로 넘김)
  const recent = readRecent().map(findItem).filter((i): i is MenuItem => !!i && on(i)).slice(0, 8);
  const recentRow = recent.length ? h('section', { class: 'mn-recent', 'aria-labelledby': 'mn-rc' },
    h('h2', { id: 'mn-rc', class: 'mn-h' }, '최근 쓴 메뉴'),
    h('div', { class: 'mn-recent__row' }, ...recent.map((i) => h('a', { class: 'mn-chip', href: i.href }, art(i.art, 20), i.name)))) : null;

  // 분류 탭 + 분류별 격자, 두 분류마다 광고 한 칸
  const tabs = groups.map((g) => h('a', { class: 'mn-tab', href: `#mn-${g.id}`, 'data-id': g.id }, g.name));
  const tabBar = h('nav', { class: 'mn-tabs', 'aria-label': '메뉴 분류' }, ...tabs);
  const sections = groups.map((g) => h('section', { class: 'mn-sec', id: `mn-${g.id}`, 'aria-labelledby': `mn-h-${g.id}` },
    h('h2', { class: 'mn-h', id: `mn-h-${g.id}` }, g.name, h('small', { class: 'num' }, String(g.items.length))),
    h('div', { class: 'mn-grid' }, ...g.items.map(tile))));
  body.append(tabBar, ...sections.flatMap((s, i) => (i % 2 === 1 && i < sections.length - 1 ? [s, adFeed(Math.floor(i / 2))] : [s])));

  // 탭 누르면 그 분류로 (주소창 해시는 바꾸지 않음: 화면 이동과 겹치지 않게)
  const setOn = (id: string) => tabs.forEach((t) => {
    const yes = t.dataset.id === id; t.classList.toggle('is-on', yes);
    if (yes) { t.setAttribute('aria-current', 'true'); t.scrollIntoView({ block: 'nearest', inline: 'center' }); } else t.removeAttribute('aria-current');
  });
  let lockUntil = 0;
  tabBar.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('.mn-tab'); if (!a) return;
    e.preventDefault();
    const sec = document.getElementById(`mn-${a.dataset.id}`); if (!sec) return;
    lockUntil = Date.now() + 700; setOn(a.dataset.id!);
    const y = sec.getBoundingClientRect().top + window.scrollY - (tabBar.getBoundingClientRect().height + 64);
    window.scrollTo({ top: y, behavior: 'smooth' });
  });
  // 지금 보이는 분류에 맞춰 탭 켜기
  const io = new IntersectionObserver((ents) => {
    if (Date.now() < lockUntil) return;
    const v = ents.filter((x) => x.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
    if (v) setOn((v.target as HTMLElement).id.slice(3));
  }, { rootMargin: '-120px 0px -60% 0px' });
  sections.forEach((s) => io.observe(s));
  if (groups[0]) setOn(groups[0].id);

  const el = h('div', { class: 'mn' },
    h('form', { class: 'mn-search', role: 'search', onsubmit: (e: Event) => { e.preventDefault(); results.querySelector('a')?.click(); } }, input),
    results, recentRow, adCarousel('top'), body,
    h('p', { class: 'mn-foot' }, '광고 표시가 있는 칸은 매장·까까바 광고예요. 포인트는 현금으로 바꿀 수 없어요.'));
  return { el, title: '전체 메뉴', dispose: () => io.disconnect() };
}
