/** 이름 옆 표시: 활동 계급(작은 그림), 관리자(특수 요원), 모임장·방장·운영진, 가게 주인·직원.
 *  계급·관리자·가게는 쇼핑 서버가, 모임 직책은 톡 서버의 방 권한이 정한다. 화면에서 지어내지 않는다 */
import { api } from '../api/index.ts';
import { h, toast, tr } from '../ui/dom.ts';
import { lucide, type LucideName } from '../ui/lucide.ts';
import { openModal } from '../ui/modal.ts';
import { insignia, RANKS } from '../ui/rank.ts';
import { dayShown, showDay } from './friend-day.ts';
import { clubRole, readMark, type Mark } from './marks-data.ts';
import type { MatrixClient } from './matrix.ts';
import { message, paint } from './session.ts';

const KEY = 'kkb-name-marks', KEEP = 600_000, got = new Map<string, { at: number; v: Mark | null }>(), wait = new Set<string>();
let timer = 0, me = '', rest = 0;
export const marksShown = () => { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } };
const ask = (ids: string[]) => api.raw<{ rows: Record<string, Mark>; hidden: boolean }>('POST', '/v1/badges/marks', { ids });
async function flush() {
  timer = 0; const ids = [...wait].slice(0, 60); for (const id of ids) wait.delete(id); if (!ids.length) return;
  try { const { rows } = await ask(ids), at = Date.now(); for (const id of ids) got.set(id, { at, v: readMark(rows[id]) }); paint(); if (wait.size) timer = window.setTimeout(() => void flush(), 200); }
  catch { rest = Date.now() + 60_000; wait.clear(); } // 쇼핑 서버가 쉬면 1분 뒤에 다시. 이름은 그대로 보인다
}
export function markOf(c: MatrixClient, id: string): Mark | null {
  if (me !== c.session.userId) { me = c.session.userId; got.clear(); wait.clear(); }
  const x = got.get(id); if ((!x || Date.now() - x.at > KEEP) && Date.now() > rest) { wait.add(id); timer ||= window.setTimeout(() => void flush(), 60); }
  return x?.v ?? null;
}
export function marksOf(c: MatrixClient, id: string): { say: string; name: () => Node; kind: string; label?: string }[] {
  const m = markOf(c, id), role = clubRole(c.rooms.values(), id, c.session.userId), ic = (n: LucideName) => () => lucide(n);
  return [
    ...(m ? [m.admin ? { say: '특수 요원', name: ic('hat-glasses'), kind: 'agent', label: '특수 요원' } : { say: RANKS[m.rank]![0], name: () => insignia(m.rank, true), kind: 'r' }] : []),
    ...(role ? [{ say: role.lead ? '모임장·방장' : '운영진', name: ic(role.lead ? 'crown' : 'shield'), kind: role.lead ? 'lead' : 'staff' }] : []),
    ...(m?.shop ? [{ say: m.shop === 'owner' ? '매장 관리자' : '매장 직원', name: ic(m.shop === 'owner' ? 'store' : 'id-card'), kind: 'shop' }] : []),
  ];
}
/** 이름 옆 작은 그림들. words면 그림 옆에 이름도 적는다(프로필) */
export function markRow(c: MatrixClient, id: string | undefined, words = false): HTMLElement | null {
  if (!id || !marksShown()) return null; const list = marksOf(c, id); if (!list.length) return null;
  return h('span', { class: `nmks${words ? ' is-words' : ''}` }, ...list.map((x) => { const t = words || x.label ? h('span', {}, x.say) : null; return h('span', { class: `nmk nmk-${x.kind}`, title: tr(x.say), ...(t ? {} : { role: 'img', 'aria-label': tr(x.say) }) }, x.name(), t); }));
}
/** 이름 옆 표시 설정: 앞의 둘은 이 기기에서, 마지막은 서버에 저장되어 다른 회원의 화면에서도 빠진다 */
export function openMarks(c: MatrixClient) {
  const flip = (label: string, note: string, on: boolean, save: (v: boolean) => unknown) => { const el = h('input', { type: 'checkbox', role: 'switch', class: 'k-switch', checked: on, onchange: async () => { el.disabled = true; try { await save(el.checked); paint(); } catch (e) { el.checked = !el.checked; toast(message(e), 'err'); } el.disabled = false; } }) as HTMLInputElement; return { el, row: h('label', { class: 'nmk-row' }, h('span', {}, h('b', {}, label), h('small', {}, note)), el) }; };
  const mine = flip('내 계급과 직책 보이기', '끄면 다른 회원에게 내 계급, 특수 요원, 매장 표시가 보이지 않아요.', true, async (on) => { await api.raw('POST', '/v1/badges/show', { on }); got.delete(c.session.userId); }); mine.el.disabled = true;
  void ask([]).then((x) => { mine.el.checked = !x.hidden; mine.el.disabled = false; }, () => {});
  const day = flip('디데이', '친구가 공개한 생일과 D-Day, 내가 적은 기념일을 이름 옆에 보여요.', dayShown(), showDay), rank = flip('계급과 직책', '친구의 활동 계급과 모임·매장 직책을 작은 그림으로 보여요.', marksShown(), (on) => { try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* 이번만 */ } });
  const key = (n: Node, t: string, k: string) => h('li', {}, h('span', { class: `nmk nmk-${k}` }, n), h('span', {}, t));
  openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '이름 옆 표시'), day.row, rank.row, mine.row,
    h('details', { class: 'nmk-help' }, h('summary', {}, '그림 뜻 보기'), h('ul', {}, key(lucide('hat-glasses'), '특수 요원 (까까바톡 관리자)', 'agent'), key(lucide('crown'), '모임장·방장', 'lead'), key(lucide('shield'), '운영진', 'staff'), key(lucide('store'), '매장 관리자', 'shop'), key(lucide('id-card'), '매장 직원', 'shop'), ...RANKS.map(([n], i) => key(insignia(i, true), n, 'r'))))), { label: '이름 옆 표시' });
}
