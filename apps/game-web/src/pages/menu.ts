/**
 * 전체 메뉴 (#/menu?c=<대분류>): 쿠팡 "카테고리"처럼 왼쪽에 대분류, 오른쪽에 중분류 제목과 소분류 3D 그림 격자.
 * 위에는 검색(초성 가능)·최근 쓴 메뉴·넘겨 보는 광고. 중분류 두 개마다 광고 한 칸.
 * 대분류를 누르면 오른쪽만 바뀌고 주소는 replaceState로 바꾼다(뒤로 가기 기록을 늘리지 않음).
 */
import { ALL_ITEMS, MENU, findItem, pathOf, searchMenu, type MenuGroup, type MenuItem } from '../menu/catalog.ts';
import { readRecent } from '../menu/recent.ts';
import { emoji3d } from '../ui/emoji3d.ts';
import { adCarousel, adFeed } from '../ui/ads.ts';
import { routeOn } from '../ui/features.ts';
import { play, setSfx, sfxOn } from '../ui/sfx.ts';
import { h, tr } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';

const tile = (i: MenuItem, withPath = false) => {
  const p = withPath ? pathOf(i.href) : null;
  return h('a', { class: 'mn-tile', href: i.href },
    h('span', { class: 'mn-tile__ic' }, emoji3d(i.em, 44), i.badge ? h('em', { class: `mn-badge mn-badge--${i.badge.toLowerCase()}` }, i.badge) : null),
    h('span', { class: 'mn-tile__n' }, i.name), p ? h('small', { class: 'mn-tile__p' }, `${p[0]} › ${p[1]}`) : null);
};

export function menuPage(): Page {
  const on = (i: MenuItem) => routeOn(i.href.split('?')[0]!);
  const groups: MenuGroup[] = MENU.map((g) => ({ ...g, subs: g.subs.map((s) => ({ ...s, items: s.items.filter(on) })).filter((s) => s.items.length) })).filter((g) => g.subs.length);
  let cur = new URLSearchParams(location.hash.split('?')[1] ?? '').get('c') ?? '';
  if (!groups.some((g) => g.id === cur)) cur = groups[0]?.id ?? '';

  // 검색: 입력하면 분류 화면 대신 결과 격자
  const input = h('input', { class: 'mn-search__in', type: 'search', placeholder: '메뉴·게임·퀴즈 찾기 (예: 볼링, ㄹㄸ)', 'aria-label': '메뉴 찾기', autocomplete: 'off', enterkeyhint: 'search' });
  const results = h('section', { class: 'mn-results', 'aria-live': 'polite', hidden: true });
  const browse = h('div', { class: 'mn-browse' });
  input.addEventListener('input', () => {
    const q = input.value.trim();
    browse.hidden = !!q; results.hidden = !q;
    if (!q) return;
    const found = searchMenu(q, ALL_ITEMS.filter(on));
    results.replaceChildren(found.length
      ? h('div', {}, h('p', { class: 'mn-results__n num' }, `${found.length}개 찾았어요`), h('div', { class: 'mn-grid' }, ...found.slice(0, 40).map((i) => tile(i, true))))
      : h('p', { class: 'mn-empty' }, `"${q}"에 맞는 메뉴가 없어요`));
  });

  // 최근 쓴 메뉴
  const recent = readRecent().map(findItem).filter((i): i is MenuItem => !!i && on(i)).slice(0, 8);
  const recentRow = recent.length ? h('section', { class: 'mn-recent', 'aria-labelledby': 'mn-rc' },
    h('h2', { id: 'mn-rc', class: 'mn-recent__h' }, '최근 쓴 메뉴'),
    h('div', { class: 'mn-recent__row' }, ...recent.map((i) => h('a', { class: 'mn-chip', href: i.href }, emoji3d(i.em, 24), i.name)))) : null;

  // 왼쪽 대분류 · 오른쪽 중분류/소분류
  const pane = h('div', { class: 'mn-pane', id: 'mn-pane', role: 'tabpanel' });
  const side = h('nav', { class: 'mn-side', role: 'tablist', 'aria-label': '대분류', 'aria-orientation': 'vertical' }, ...groups.map((g) => {
    const b = h('button', { class: 'mn-side__b', type: 'button', role: 'tab', 'aria-controls': 'mn-pane', 'data-id': g.id }, emoji3d(g.em, 30), h('span', {}, g.name));
    b.addEventListener('click', () => { if (cur === g.id) return; cur = g.id; play('tap'); paint(); history.replaceState(null, '', `#/menu?c=${g.id}`);
      const top = browse.getBoundingClientRect().top + window.scrollY - 64; if (window.scrollY > top) window.scrollTo({ top }); });
    return b;
  }));
  side.addEventListener('keydown', (e) => { // 위·아래 화살표로 대분류 이동
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; e.preventDefault();
    const bs = [...side.querySelectorAll<HTMLButtonElement>('button')], i = bs.indexOf(document.activeElement as HTMLButtonElement);
    const n = bs[(i + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length]; n?.focus(); n?.click();
  });
  function paint() {
    const g = groups.find((x) => x.id === cur)!;
    side.querySelectorAll<HTMLButtonElement>('button').forEach((b) => { const yes = b.dataset.id === cur; b.setAttribute('aria-selected', String(yes)); b.tabIndex = yes ? 0 : -1; });
    const total = g.subs.reduce((a, s) => a + s.items.length, 0);
    pane.setAttribute('aria-label', g.name);
    pane.replaceChildren(
      h('header', { class: 'mn-pane__head' }, emoji3d(g.em, 36), h('h2', {}, g.name), h('span', { class: 'num' }, `${total}개`)),
      h('nav', { class: 'mn-subnav', 'aria-label': '중분류' }, ...g.subs.map((s, i) => h('a', { href: `#mn-s${i}`, onclick: (e: Event) => { e.preventDefault(); document.getElementById(`mn-s${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }, s.name))),
      ...g.subs.flatMap((s, i) => {
        const sec = h('section', { class: 'mn-sec', id: `mn-s${i}`, 'aria-labelledby': `mn-sh${i}` },
          h('h3', { class: 'mn-h', id: `mn-sh${i}` }, s.name, h('small', { class: 'num' }, String(s.items.length))),
          h('div', { class: 'mn-grid' }, ...s.items.map((it) => tile(it))));
        return i % 2 === 1 && i < g.subs.length - 1 ? [sec, adFeed(i >> 1)] : [sec];
      }));
  }
  if (cur) paint();
  // 왼쪽 분류 줄은 왼쪽으로 밀면 숨고, 오른쪽으로 밀거나 손잡이를 누르면 다시 나온다 (화면 맨 끝은 휴대폰의 뒤로 가기 몫이라 피한다)
  const fold = (on: boolean) => { browse.classList.toggle('is-folded', on); opener.hidden = !on; opener.setAttribute('aria-expanded', String(!on)); };
  const opener = h('button', { class: 'mn-open', type: 'button', hidden: true, 'aria-label': '분류 펴기', onclick: () => fold(false) }, '›');
  let x0 = 0, y0 = 0, onSide = false;
  browse.addEventListener('touchstart', (e) => { const t = e.touches[0]!; x0 = t.clientX; y0 = t.clientY; onSide = side.contains(e.target as Node); }, { passive: true });
  browse.addEventListener('touchend', (e) => { const t = e.changedTouches[0]!, dx = t.clientX - x0, dy = t.clientY - y0; if (Math.abs(dx) < 60 || Math.abs(dx) < 2 * Math.abs(dy)) return;
    if (dx < 0 && onSide && !browse.classList.contains('is-folded')) fold(true); else if (dx > 0 && x0 > 24 && browse.classList.contains('is-folded')) fold(false); });
  browse.append(opener, side, pane);

  // 좁은 화면에서는 위쪽 소리 단추가 숨으므로 여기에도 둔다
  const sound = h('button', { class: 'btn btn--line btn--block mn-sound', type: 'button' }, sfxOn() ? '효과음 끄기' : '효과음 켜기');
  sound.addEventListener('click', () => { setSfx(!sfxOn()); sound.textContent = tr(sfxOn() ? '효과음 끄기' : '효과음 켜기'); });
  const el = h('div', { class: 'mn' },
    h('form', { class: 'mn-search', role: 'search', onsubmit: (e: Event) => { e.preventDefault(); results.querySelector('a')?.click(); } }, input),
    recentRow, adCarousel('top'), results, browse, sound,
    h('p', { class: 'mn-foot' }, '"광고" 표시는 매장·까까바 광고예요. 포인트는 현금으로 바꿀 수 없어요. 3D 그림: Microsoft Fluent Emoji (MIT)'));
  return { el, title: '전체 메뉴' };
}
