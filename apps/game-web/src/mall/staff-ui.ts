/** 가게 직원(스위치 mallstaff): 직원 화면(일하는 가게의 진행 중 주문)과 주인이 보는 직원 기록 */
import '../mall.css';
import { api } from '../api/index.ts';
import { fmtWon, h, raw, set, toast, tr } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { btn } from './ui.ts';

interface StaffOrder { id: string; status: string; lines: { name: string; qty: number }[]; total: number; pickupCode: string | null; pickupAt: string | null; table: number | null; shipping: boolean }
const NEXT: Record<string, [string, string][]> = { placed: [['accept', '주문 받기']], accepted: [['ready', '준비 끝']], ready: [['picked', '손님이 받아 감'], ['noshow', '오지 않음']] };
const DONE: Record<string, string> = { accept: '받았어요', ready: '준비 끝', picked: '건넸어요', noshow: '오지 않음' };

/** 직원 화면: 주문 받기·준비 끝·건넴만. 취소·환불은 가게 주인이 해요 */
export function staffPage(): Page {
  const el = h('div', { class: 'ml' });
  const load = async () => {
    let r: { shops: { shopId: string; name: string; orders: StaffOrder[] }[] };
    try { r = await api.raw('GET', '/v1/mall/staff/orders'); } catch { set(el, h('div', { class: 'empty' }, h('h2', {}, '업데이트 중이에요'), h('p', {}, '조금 뒤에 다시 이용해 주세요.'))); return; }
    if (!r.shops.length) { set(el, h('div', { class: 'empty' }, h('h2', {}, '일하는 가게가 없어요'), h('p', {}, '가게 주인이 가게 정보에서 내 톡 아이디를 직원으로 넣으면 여기에 주문이 보여요.'))); return; }
    set(el, h('p', { class: 'muted' }, '주문 받기·준비 끝·건넴만 할 수 있어요. 취소와 환불은 가게 주인이 해요. 내가 한 일은 가게 주인에게 기록으로 남아요.'), ...r.shops.map((s) => h('section', { class: 'sheet' }, h('h2', {}, raw(s.name)),
      s.orders.length ? h('ul', { class: 'mq-rows' }, ...s.orders.map((o) => h('li', {}, h('b', { class: 'num' }, o.table ? tr('테이블 {0}번').replace('{0}', String(o.table)) : raw(o.pickupCode ?? '')), h('span', {}, raw(o.lines.map((l) => `${l.name} × ${l.qty}`).join(', ')), ` · ${fmtWon(o.total)}`),
        h('span', { class: 'cta-row' }, ...(o.shipping ? [] : NEXT[o.status] ?? []).map(([a, label]) => btn(label, 'btn--sm', async () => { await api.raw('POST', `/v1/mall/orders/${o.id}/${a}`, {}); toast(DONE[a] ?? '했어요'); await load(); })))))) : h('p', { class: 'muted' }, '진행 중인 주문이 없어요.'))));
  };
  void load(); return { el, title: '직원으로 일하는 가게' };
}

/** 주인: 직원이 한 일 */
export function staffLog(): HTMLElement {
  const box = h('section', { class: 'sheet' }, h('h3', {}, '직원이 한 일'), h('p', { class: 'muted' }, '불러오는 중'));
  void api.raw<{ rows: { who: string; order: string; action: string; at: number }[] }>('GET', '/v1/mall/staff/log').then(({ rows }) => set(box, h('h3', {}, '직원이 한 일'),
    rows.length ? h('ul', { class: 'ml-lines' }, ...rows.slice(0, 30).map((r) => h('li', {}, h('span', {}, raw(r.who), ' · ', tr(DONE[r.action] ?? r.action)), h('small', { class: 'muted' }, new Date(r.at).toLocaleString())))) : h('p', { class: 'muted' }, '아직 기록이 없어요.')), () => box.remove());
  return box;
}
