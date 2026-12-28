/**
 * 전체 메뉴 (#/menu?c=<대분류>): 쿠팡 "카테고리"처럼 왼쪽에 대분류, 오른쪽에 중분류 제목과 소분류 3D 그림 격자.
 * 위에는 검색(초성 가능)·최근 쓴 메뉴·넘겨 보는 광고. 중분류 두 개마다 광고 한 칸.
 * 대분류를 누르면 오른쪽만 바뀌고 주소는 replaceState로 바꾼다(뒤로 가기 기록을 늘리지 않음).
 */
import { ALL_ITEMS, MENU, findItem, pathOf, searchMenu, type MenuGroup, type MenuItem } from '../menu/catalog.ts';
import { readRecent } from '../menu/recent.ts';
import { itemIcon, menuIcon } from '../ui/menu-icon.ts';
import { adCarousel, adFeed } from '../ui/ads.ts';
import { routeOn } from '../ui/features.ts';
import { play, setSfx, sfxOn } from '../ui/sfx.ts';
import { h, raw, tr } from '../ui/dom.ts';
import { TALK } from '../talk/flag.ts';
import { finder } from '../menu/find.ts';
import type { Hit } from '../menu/find-all.ts';
import { chipBar } from '../ui/chipbar.ts';
import { menuRows } from './lists.ts';
import type { Page } from '../ui/shell.ts';

const tile = (i: MenuItem, withPath = false) => {
  const p = withPath ? pathOf(i.href) : null;
  return h('a', { class: 'mn-tile', href: i.href },
    h('span', { class: 'mn-tile__ic' }, itemIcon(i.href, i.em, 28), i.badge ? h('em', { class: `mn-badge mn-badge--${i.badge.toLowerCase()}` }, i.badge) : null),
    h('span', { class: 'mn-tile__n' }, i.name), p ? h('small', { class: 'mn-tile__p' }, `${p[0]} › ${p[1]}`) : null);
};

export function menuPage(): Page {
  const on = (i: MenuItem) => routeOn(i.href.split('?')[0]!);
  const groups: MenuGroup[] = MENU.map((g) => ({ ...g, subs: g.subs.map((s) => ({ ...s, items: s.items.filter(on) })).filter((s) => s.items.length) })).filter((g) => g.subs.length);
  let cur = new URLSearchParams(location.hash.split('?')[1] ?? '').get('c') ?? '';
  if (!groups.some((g) => g.id === cur)) cur = groups[0]?.id ?? '';

  // 찾기: 메뉴와 게임, 친구, 대화, 모임, 글, 가게, 상품을 한 번에. 찾은 말은 이 기기에만 남는다
  const input = h('input', { class: 'mn-search__in', type: 'search', placeholder: TALK ? '무엇이든 찾아보세요 (예: 고스톱, 김밥, ㄹㄸ)' : '메뉴·게임·퀴즈 찾기 (예: 볼링, ㄹㄸ)', 'aria-label': TALK ? '앱 전체에서 찾기' : '메뉴 찾기', autocomplete: 'off', enterkeyhint: 'search', maxlength: 60 });
  const results = h('section', { class: 'mn-results', 'aria-live': 'polite', hidden: true });
  const browse = h('div', { class: 'mn-browse' }), past = h('div', { class: 'mn-past', hidden: true });
  let kit: { x: typeof import('../menu/find-all.ts'); shelf: Awaited<ReturnType<typeof import('../menu/find-all.ts').loadShelf>> | null } | undefined, asked = false, timer = 0;
  const load = () => { if (!TALK || asked) return; asked = true; void import('../menu/find-all.ts').then(async (x) => { kit = { x, shelf: null }; search(); kit.shelf = await x.loadShelf(); search(); }).catch(() => { asked = false; search(); }); };
  const group = (name: string, all: Hit[]) => { let n = 5; const list = h('ul', { class: 'mn-hits' }), more = h('button', { class: 'mn-more', type: 'button' }, '더 보기');
    const draw = () => { list.replaceChildren(...all.slice(0, n).map((x) => { const kids = [h('span', { class: 'mn-hit__p' }, x.pic()), h('span', { class: 'mn-hit__t' }, h('b', {}, raw(x.title)), x.sub ? h('small', {}, raw(x.sub)) : null)];
      return h('li', {}, typeof x.to === 'string' ? h('a', { class: 'mn-hit', href: x.to }, ...kids) : h('button', { class: 'mn-hit', type: 'button', onclick: x.to }, ...kids)); })); more.hidden = all.length <= n; };
    more.onclick = () => { n += 20; draw(); }; draw(); return h('section', {}, h('h2', { class: 'mn-h' }, name, h('small', { class: 'num' }, String(all.length))), list, more); };
  function search() {
    const q = input.value.trim(); browse.hidden = !!q; results.hidden = !q; past.hidden = !!q || !past.childElementCount;
    if (!q) return;
    const f = finder(q), pool = ALL_ITEMS.filter(on), found = [...new Set([...searchMenu(q, pool), ...f.like.flatMap((w) => searchMenu(w, pool))])], groups = kit ? kit.x.findAll(f, q, kit.shelf) : [], wait = TALK && !kit?.shelf && asked;
    const n = found.length + groups.reduce((a, g) => a + g.hits.length, 0);
    results.replaceChildren(h('p', { class: 'mn-results__n num' }, n ? tr('{0}개 찾았어요').replace('{0}', String(n)) : wait ? tr('찾고 있어요') : raw(tr('"{0}"에 맞는 것이 없어요').replace('{0}', q)).textContent!),
      ...(TALK && f.like.length ? [h('div', { class: 'mn-like' }, h('span', {}, '비슷한 말'), ...f.like.map((w) => h('button', { class: 'mn-chip', type: 'button', onclick: () => { input.value = w; search(); } }, raw(w))))] : []),
      ...(found.length ? [h('section', {}, h('h2', { class: 'mn-h' }, '메뉴', h('small', { class: 'num' }, String(found.length))), h('div', { class: 'mn-grid' }, ...found.slice(0, 12).map((i) => tile(i, true))))] : []), ...groups.map((g) => group(g.name, g.hits)),
      ...(n && wait ? [h('p', { class: 'mn-empty' }, '가게와 모임을 더 찾고 있어요')] : []));
  }
  const PAST = 'kkb-find', seenBefore = () => { try { const v = JSON.parse(localStorage.getItem(PAST) ?? '[]') as unknown; return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 8) : []; } catch { return []; } };
  const keep = (list: string[]) => { try { localStorage.setItem(PAST, JSON.stringify(list.slice(0, 8))); } catch { /* 저장소를 쓸 수 없는 환경 */ } drawPast(); };
  function drawPast() { const list = seenBefore(); past.replaceChildren(...(list.length ? [h('span', {}, '최근 찾은 말'), ...list.map((w) => h('button', { class: 'mn-chip', type: 'button', onclick: () => { input.value = w; load(); search(); } }, raw(w))), h('button', { class: 'mn-more', type: 'button', onclick: () => keep([]) }, '모두 지우기')] : [])); past.hidden = !list.length || !!input.value.trim(); }
  const remember = () => { const q = input.value.trim(); if (q) keep([q, ...seenBefore().filter((x) => x !== q)]); };
  input.addEventListener('focus', load); input.addEventListener('input', () => { load(); clearTimeout(timer); timer = window.setTimeout(search, 150); });
  results.addEventListener('click', (e) => { if ((e.target as Element).closest('a, .mn-hit')) remember(); }); drawPast();

  // 최근 쓴 메뉴
  const recent = readRecent().map(findItem).filter((i): i is MenuItem => !!i && on(i)).slice(0, 8);
  const recentRow = recent.length ? h('section', { class: 'mn-recent', 'aria-labelledby': 'mn-rc' },
    h('h2', { id: 'mn-rc', class: 'mn-recent__h' }, '최근 쓴 메뉴'),
    h('div', { class: 'mn-recent__row' }, ...recent.map((i) => h('a', { class: 'mn-chip', href: i.href }, itemIcon(i.href, i.em, 20), i.name)))) : null;

  // 왼쪽 대분류 · 오른쪽 중분류/소분류
  const pane = h('div', { class: 'mn-pane', id: 'mn-pane', role: 'tabpanel' });
  const side = h('nav', { class: 'mn-side', role: 'tablist', 'aria-label': '대분류', 'aria-orientation': 'vertical' }, ...groups.map((g) => {
    const b = h('button', { class: 'mn-side__b', type: 'button', role: 'tab', 'aria-controls': 'mn-pane', 'data-id': g.id }, menuIcon(g.em, 24), h('span', {}, g.name));
    b.addEventListener('click', () => { if (cur === g.id) return; cur = g.id; play('tap'); paint(); history.replaceState(null, '', `#/menu?c=${g.id}`);
      if (pane.getBoundingClientRect().top < 64) browse.scrollIntoView({ block: 'start' }); });
    return b;
  }));
  side.addEventListener('keydown', (e) => { // 위·아래 화살표로 대분류 이동
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; e.preventDefault();
    const bs = [...side.querySelectorAll<HTMLButtonElement>('button')], i = bs.indexOf(document.activeElement as HTMLButtonElement);
    const n = bs[(i + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length]; n?.focus(); n?.click();
  });
  let spy: ReturnType<typeof chipBar> | undefined;
  function paint() {
    const g = groups.find((x) => x.id === cur)!;
    side.querySelectorAll<HTMLButtonElement>('button').forEach((b) => { const yes = b.dataset.id === cur; b.setAttribute('aria-selected', String(yes)); b.tabIndex = yes ? 0 : -1; });
    const total = g.subs.reduce((a, s) => a + s.items.length, 0);
    pane.setAttribute('aria-label', g.name);
    spy?.dispose(); spy = chipBar(g.subs.map((s, i) => ({ id: `mn-s${i}`, label: s.name })), '중분류', 'mn-subnav', 180);
    pane.replaceChildren(
      h('header', { class: 'mn-pane__head' }, menuIcon(g.em, 24), h('h2', {}, g.name), h('span', { class: 'num' }, `${total}개`)),
      spy.el,
      ...g.subs.flatMap((s, i) => {
        const sec = h('section', { class: 'mn-sec', id: `mn-s${i}`, 'aria-labelledby': `mn-sh${i}` },
          h('h3', { class: 'mn-h', id: `mn-sh${i}` }, s.name, h('small', { class: 'num' }, String(s.items.length))),
          h('div', { class: 'mn-grid' }, ...s.items.map((it) => tile(it))));
        return i % 2 === 1 && i < g.subs.length - 1 ? [sec, adFeed(i >> 1)] : [sec];
      }));
    spy.watch(pane);
  }
  if (cur && !TALK) paint();
  // 왼쪽 분류 줄은 왼쪽으로 밀면 숨고, 오른쪽으로 밀거나 손잡이를 누르면 다시 나온다 (화면 맨 끝은 휴대폰의 뒤로 가기 몫이라 피한다)
  const fold = (on: boolean) => { browse.classList.toggle('is-folded', on); opener.hidden = !on; opener.setAttribute('aria-expanded', String(!on)); };
  const opener = h('button', { class: 'mn-open', type: 'button', hidden: true, 'aria-label': '분류 펴기', onclick: () => fold(false) }, '›');
  let x0 = 0, y0 = 0, onSide = false;
  browse.addEventListener('touchstart', (e) => { const t = e.touches[0]!; x0 = t.clientX; y0 = t.clientY; onSide = side.contains(e.target as Node); }, { passive: true });
  browse.addEventListener('touchend', (e) => { const t = e.changedTouches[0]!, dx = t.clientX - x0, dy = t.clientY - y0; if (Math.abs(dx) < 60 || Math.abs(dx) < 2 * Math.abs(dy)) return;
    if (dx < 0 && onSide && !browse.classList.contains('is-folded')) fold(true); else if (dx > 0 && x0 > 24 && browse.classList.contains('is-folded')) fold(false); });
  // 톡 앱은 링크의 자리대로 대분류 제목 아래 한 줄씩 모두 펼친다
  if (TALK) browse.replaceChildren(...menuRows()); else browse.append(opener, side, pane);

  // 좁은 화면에서는 위쪽 소리 단추가 숨으므로 여기에도 둔다
  const sound = h('button', { class: 'btn btn--line btn--block mn-sound', type: 'button' }, sfxOn() ? '효과음 끄기' : '효과음 켜기');
  sound.addEventListener('click', () => { setSfx(!sfxOn()); sound.textContent = tr(sfxOn() ? '효과음 끄기' : '효과음 켜기'); });
  const el = h('div', { class: 'mn' },
    h('form', { class: 'mn-search', role: 'search', onsubmit: (e: Event) => { e.preventDefault(); clearTimeout(timer); search(); remember(); input.blur(); } }, input),
    past, results, ...(TALK ? [browse, recentRow, adCarousel('top')] : [recentRow, adCarousel('top'), browse]), sound,
    h('p', { class: 'mn-foot' }, '"광고" 표시는 매장·까까바 광고예요. 포인트는 현금으로 바꿀 수 없어요. 3D 그림: Microsoft Fluent Emoji (MIT)'));
  return { el, title: '전체 메뉴', dispose: () => spy?.dispose() };
}
