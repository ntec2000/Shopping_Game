/**
 * 관리자 게시판 줄: 한 줄에 제목, 짧은 설명, 상태만 보이고 누르면 나머지(내용, 단추)가 아래로 펼쳐진다.
 * 첫 <b>는 제목, 첫 <small>은 설명, 다음 <b>는 값, .adm-tag는 상태로 한 줄에 놓고 나머지는 펼친 칸에 넣는다.
 */
import { h, type Child } from './dom.ts';
import './board-row.css';

export function brow(...kids: Child[]): HTMLLIElement {
  const line: Node[] = [], rest: Child[] = []; let title = false, info = false;
  for (const k of kids) {
    if (!(k instanceof HTMLElement)) { if (k !== null && k !== undefined && k !== false) rest.push(k); continue; }
    if (k.tagName === 'B') { k.classList.add(title ? 'brd-v' : 'brd-t'); title = true; line.push(k); }
    else if (k.tagName === 'SMALL' && !info) { info = true; line.push(k); }
    else if (k.classList.contains('adm-tag')) line.push(k);
    else rest.push(k);
  }
  return h('li', { class: 'brd' }, h('details', {}, h('summary', {}, ...line), rest.length ? h('div', { class: 'brd-more' }, ...rest) : null));
}
/** 칸을 맞춘 게시판(회원 목록): 머리줄과 같은 칸 너비를 쓴다. wide 칸은 넓은 화면에서만 */
export const bcell = (text: Child, wide = false) => h('span', { class: wide ? 'brd-c is-wide' : 'brd-c' }, text);
export const btable = (cls: string, heads: readonly [string, boolean?][], rows: readonly { cells: Child[]; more: Child[] }[]) => h('div', { class: `brd-table ${cls}` },
  h('div', { class: 'brd-head', 'aria-hidden': 'true' }, ...heads.map(([t, wide]) => bcell(t, wide))),
  h('ul', { class: 'gd-devices' }, ...rows.map((r) => h('li', { class: 'brd' }, h('details', {}, h('summary', {}, ...r.cells), h('div', { class: 'brd-more' }, ...r.more))))));
/** 펼친 칸의 이름과 값 표 */
export const bfacts = (rows: readonly (readonly [string, Child])[]) => h('dl', { class: 'brd-dl' }, ...rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
