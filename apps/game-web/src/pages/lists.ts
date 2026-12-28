/** 게임 전체(#/games)와 내 위젯(#/widgets), 전체 메뉴의 줄 목록 */
import '../lay.css';
import { MENU, type MenuItem } from '../menu/catalog.ts';
import { emoji3d } from '../ui/emoji3d.ts';
import { routeOn } from '../ui/features.ts';
import { fmtNum, h, set, tr } from '../ui/dom.ts';
import { widgetBoard } from '../ui/widgets.ts';
import type { Page } from '../ui/shell.ts';

const on = (i: MenuItem) => routeOn(i.href.split('?')[0]!), badge = (i: MenuItem) => i.badge ? h('em', { class: 'ly-new' }, i.badge) : null;
/** 대분류 제목 아래 중분류마다 한 칸, 메뉴는 한 줄씩 */
export const menuRows = () => MENU.flatMap((g) => { const subs = g.subs.map((s) => ({ name: s.name, items: s.items.filter(on) })).filter((s) => s.items.length);
  return subs.length ? [h('section', { class: 'ly-rows', id: `mn-${g.id}` }, h('h2', {}, emoji3d(g.em, 24), ' ', h('span', {}, g.name)), ...subs.map((s) => h('div', { class: 'ly-rows__b' }, h('h3', {}, s.name), ...s.items.map((i) => h('a', { href: i.href }, emoji3d(i.em, 26), h('span', {}, h('b', {}, i.name), badge(i), i.tags ? h('small', { class: 'ly-sub' }, i.tags) : null), h('i', { class: 'go', 'aria-hidden': 'true' }))))))] : []; });

export function gamesPage(): Page {
  const subs = (MENU.find((g) => g.id === 'game')?.subs ?? []).map((s) => ({ name: s.name, items: s.items.filter(on) })).filter((s) => s.items.length), total = new Set(subs.flatMap((s) => s.items.map((i) => i.href))).size;
  const q = h('input', { class: 'inp', type: 'search', maxlength: 30, autocomplete: 'off', placeholder: tr('게임 이름 검색 ({0}개)').replace('{0}', fmtNum(total)), 'aria-label': '게임 이름 검색' }), chips = h('div', { class: 'ly-pick is-row', role: 'group', 'aria-label': '게임 종류' }), out = h('div', { class: 'ly', 'aria-live': 'polite' });
  let pick = '';
  const draw = () => {
    set(chips, ...['', ...subs.map((s) => s.name)].map((n) => h('button', { type: 'button', 'aria-pressed': String(pick === n), onclick: () => { pick = n; draw(); } }, n || '전체')));
    const w = q.value.trim().toLowerCase(), found = subs.filter((s) => !pick || s.name === pick).map((s) => ({ name: s.name, items: s.items.filter((i) => !w || `${tr(i.name)} ${i.name} ${i.tags ?? ''} ${s.name}`.toLowerCase().includes(w)) })).filter((s) => s.items.length);
    set(out, ...found.flatMap((s) => [h('div', { class: 'ly-h' }, h('h2', {}, s.name), h('span', { class: 'muted num' }, tr('{0}개').replace('{0}', fmtNum(s.items.length)))), h('div', { class: 'ly-games' }, ...s.items.map((i) => h('a', { href: i.href }, emoji3d(i.em, 28), h('span', {}, h('b', {}, i.name), badge(i)))))]), found.length ? null : h('p', { class: 'empty' }, '찾는 게임이 없어요.'));
  };
  q.addEventListener('input', draw); draw();
  return { title: tr('캐주얼 게임 ({0}종)').replace('{0}', fmtNum(total)), el: h('div', { class: 'ly' }, h('p', { class: 'ly-say' }, '🎮 ', h('span', {}, '자투리 시간에 게임을 즐기면서 포인트 적립하세요')), q, chips, out) };
}
export const widgetsPage = (): Page => ({ title: '내 위젯', el: widgetBoard('home') });
