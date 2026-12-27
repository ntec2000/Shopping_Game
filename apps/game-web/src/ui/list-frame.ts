/**
 * 관리자 화면의 공통 목록 틀(게시판 모양): 찾기, 거르기, 정렬, 쪽 넘기기, 여러 개 고르기, 누르면 자세히.
 * 회원 관리에 먼저 쓰고, 신고·가게·주문 관리도 이 틀로 옮긴다. 한 줄에 한 개씩, 머리줄과 칸을 맞춘다.
 */
import { h, set, toast, tr, type Child } from './dom.ts';
import { actBtn } from '../talk/session.ts';
import { bcell } from './board-row.ts';

export interface Query { q: string; filter: string; sort: string; page: number }
export interface Loaded<T> { rows: T[]; total: number; pageSize: number }
export interface Bulk<T> { label: string; run: (picked: T[]) => Promise<unknown> }

export function listFrame<T>(o: {
  label: string; filters: readonly (readonly [string, string])[]; sorts: readonly (readonly [string, string])[];
  load: (q: Query) => Promise<Loaded<T>>; key: (row: T) => string; heads: readonly [string, boolean?][]; cells: (row: T) => Child[]; open: (row: T) => void; bulk?: Bulk<T>[];
}) {
  const q: Query = { q: '', filter: '', sort: o.sorts[0]?.[0] ?? '', page: 1 }, picked = new Map<string, T>(); let turn = 0, wait = 0;
  const find = h('input', { class: 'inp', type: 'search', maxlength: 40, placeholder: tr('이름이나 아이디'), 'aria-label': tr(`${o.label} 찾기`), autocomplete: 'off' });
  const sort = h('select', { class: 'inp', 'aria-label': tr('정렬') }, ...o.sorts.map(([k, t]) => h('option', { value: k }, tr(t))));
  const chips = h('div', { class: 'pc-pills', role: 'group', 'aria-label': tr('거르기') }), list = h('div', { class: 'lf' }), bar = h('div', { class: 'adm-acts lf-bulk' });
  const drawChips = () => set(chips, ...o.filters.map(([k, t]) => h('button', { type: 'button', class: q.filter === k ? 'is-on' : '', 'aria-pressed': String(q.filter === k), onclick: () => { q.filter = k; q.page = 1; picked.clear(); void load(); } }, tr(t))));
  const drawBar = () => set(bar, ...(o.bulk && picked.size ? [h('b', {}, tr('{0}개 고름').replace('{0}', String(picked.size))), ...o.bulk.map((b) => actBtn(b.label, 'btn--ghost btn--sm', async () => { await b.run([...picked.values()]); picked.clear(); await load(); })), actBtn('고르기 풀기', 'btn--ghost btn--sm', async () => { picked.clear(); await load(); })] : []));
  const load = async () => {
    const t = ++turn; drawChips();
    try {
      const r = await o.load(q); if (t !== turn) return;
      const pages = Math.max(1, Math.ceil(r.total / r.pageSize));
      set(list, h('p', { class: 'muted', role: 'status' }, tr('{0}개 · {1}/{2}쪽').replace('{0}', r.total.toLocaleString()).replace('{1}', String(q.page)).replace('{2}', String(pages))),
        r.rows.length ? h('div', { class: 'brd-head', 'aria-hidden': 'true' }, ...o.heads.map(([t, wide]) => bcell(tr(t), wide))) : null,
        r.rows.length ? h('ul', { class: 'gd-devices lf-rows' }, ...r.rows.map((row) => {
          const k = o.key(row), box = o.bulk ? h('input', { type: 'checkbox', 'aria-label': tr('고르기'), checked: picked.has(k), onchange: () => { if (box!.checked) picked.set(k, row); else picked.delete(k); drawBar(); } }) as HTMLInputElement : null;
          return h('li', { class: 'lf-row' }, box, h('button', { type: 'button', class: 'lf-open', onclick: () => o.open(row) }, ...o.cells(row)));
        })) : h('p', { class: 'muted' }, tr('찾는 것이 없어요.')),
        h('div', { class: 'adm-acts' }, q.page > 1 ? actBtn('이전', 'btn--ghost btn--sm', async () => { q.page--; await load(); }) : null, q.page < pages ? actBtn('다음', 'btn--ghost btn--sm', async () => { q.page++; await load(); }) : null));
      drawBar();
    } catch (e) { if (t === turn) { set(list, h('p', { role: 'alert' }, (e as Error).message)); toast((e as Error).message, 'err'); } }
  };
  find.oninput = () => { clearTimeout(wait); wait = window.setTimeout(() => { q.q = find.value.trim(); q.page = 1; void load(); }, 400); };
  sort.onchange = () => { q.sort = sort.value; q.page = 1; void load(); };
  void load();
  return { el: h('div', { class: 'lf-frame' }, h('div', { class: 'lf-tools' }, find, sort), chips, bar, list), reload: load };
}
