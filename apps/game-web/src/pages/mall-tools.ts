/** 내 가게의 살림: 알림, 매출, 표로 한꺼번에, 주문 일부 취소. 서버(0040)가 있을 때만 부른다 */
import { api } from '../api/index.ts';
import { featureOn } from '../ui/features.ts';
import { fmtWon, h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import { saveFile } from '../ui/app-shell.ts';
import { openModal } from '../ui/modal.ts';
import { csv } from '../talk/app/own.ts';
import { mall, type Alerts, type BulkRow, type MallOrder, type Mine } from '../mall/api.ts';
import { type Shop } from '../mall/product.ts';
import { afterPartial } from '../mall/ship.ts';
import { CODES, ROWS, decodeCsv, fillSales, itemRows, orderRows, readItems, readShips, shipRows, type Bad, type Sale } from '../mall/table.ts';
import { btn } from '../mall/ui.ts';
import '../stats/glass.css';
import { rise, settle } from '../stats/rise.ts';
import { ORDER_STATUS } from './orders.ts';

const today = (back = 0) => new Date(Date.now() + 9 * 3_600_000 - back * 86_400_000).toISOString().slice(0, 10);
export const down = (name: string, rows: string[][]) => saveFile(`${name}-${today()}.csv`, new Blob([csv(rows)], { type: 'text/csv' }));
/** 다시 올리지 않는 표만 첫 줄을 앱의 말로 바꾼다 */
const heads = (rows: string[][]) => [rows[0]!.map((x) => tr(x)), ...rows.slice(1)];

export function alertBox(a: Alerts, d: Mine, go: (tab: string) => void): HTMLElement | null {
  if (!a.orders.length && !a.stock.length) return null;
  const name = (id: string) => d.products.find((p) => p.id === id)?.name ?? '';
  return h('section', { class: 'ml-say ml-alert' }, a.orders.length ? h('button', { type: 'button', onclick: () => go('orders') }, `새 주문 ${a.orders.length}건을 확인해 주세요`) : null,
    a.stock.length ? h('details', {}, h('summary', {}, `재고가 적은 상품 ${a.stock.length}개`), h('ul', {}, ...a.stock.slice(0, 50).map((s) => h('li', {}, raw(`${name(s.itemId)}${s.key ? ` (${s.key})` : ''} `), h('b', { class: 'num' }, s.stock ? `${s.stock}개` : '품절'))))) : null);
}

export function salesTab(): HTMLElement {
  const box = h('section', { class: 'sheet' }), out = h('div', {}), chips = h('div', { class: 'ml-chips', role: 'group', 'aria-label': '기간' }); let days = 7, asked = 0, by: keyof Sale = 'date', up = false;
  const load = async () => {
    const my = ++asked, from = today(days - 1), to = today(); set(chips, ...[7, 30, 90].map((n) => h('button', { type: 'button', 'aria-pressed': String(n === days), onclick: () => { days = n; void load().catch((e: Error) => toast(e.message, 'err')); } }, `${n}일`)));
    const rows = fillSales((await mall.sales(from, to)).rows, from, to); if (my !== asked) return;
    const top = Math.max(1, ...rows.map((r) => r.total)), sum = (k: 'count' | 'total') => rows.reduce((n, r) => n + r[k], 0), list: Sale[] = rows.filter((r) => days === 7 || r.count), lines = h('tbody', {}), marks: [HTMLElement, keyof Sale][] = [];
    // 표의 제목을 누르면 그 칸의 순서로 바뀐다. 한 번 더 누르면 거꾸로
    const sort = () => { list.sort((a, b) => (a[by] < b[by] ? -1 : a[by] > b[by] ? 1 : a.date < b.date ? -1 : 1) * (up ? 1 : -1)); marks.forEach(([th, k]) => th.setAttribute('aria-sort', k !== by ? 'none' : up ? 'ascending' : 'descending'));
      set(lines, ...list.map((r) => h('tr', { style: `--w:${Math.round(r.total / top * 100)}%` }, h('th', { scope: 'row' }, raw(r.date.slice(5).replace('-', '. '))), h('td', { class: 'num' }, raw(String(r.count))), h('td', { class: 'num' }, fmtWon(r.total))))); };
    const head = (label: string, k: keyof Sale) => { const th = h('th', { scope: 'col' }, h('button', { type: 'button', onclick: () => { up = k === by && !up; by = k; sort(); } }, label)); marks.push([th, k]); return th; };
    const table = h('table', { class: 'ml-sales' }, h('thead', {}, h('tr', {}, head('날짜', 'date'), head('주문', 'count'), head('매출', 'total'))), lines); sort();
    set(out, h('p', {}, rise(h('b', { class: 'num ml-big-n' }, fmtWon(sum('total'))), 'sales', sum('total'), fmtWon), h('small', {}, raw(' '), `주문 ${sum('count')}건`)),
      list.length ? table : h('p', { class: 'muted' }, '이 기간에는 매출이 없어요.'),
      btn('매출을 표로 저장', 'btn--ghost btn--block', () => down(tr('매출'), heads([['날짜', '주문', '매출'], ...rows.map((r) => [r.date, String(r.count), String(r.total)])]))));
    if (my > 1) settle(out);
  };
  set(box, h('h3', {}, '날짜별 매출'), chips, out, h('p', { class: 'muted' }, '손님이 받은 주문만, 주문한 날짜로 세요. 최근 90일까지 볼 수 있어요.')); void load().catch((e: Error) => set(out, h('p', { class: 'muted' }, raw(e.message)))); return h('div', { class: 'st-glass' }, box);
}

/** 표를 골라 줄마다 살핀 뒤, 넣을 줄 수를 보여 주고 보낸다. 받지 않은 줄은 까닭을 남긴다 */
/** 표 줄 보내기: 일 줄이 켜져 있으면 2,000줄까지 받아 두고 50줄씩 진행을 보여 주며 처리한다. 화면을 닫으면 멈추고, 다시 올리면 하던 일부터 마친다 */
async function sendRows(type: 'items' | 'shipments', rows: object[], tick: (t: string) => void): Promise<BulkRow[]> {
  if (!featureOn('malljobs')) return (await mall.bulk(type, rows)).rows;
  type Job = { id: string; total: number; done: number; failed: { row: number; code: string }[]; state: string };
  const { jobs } = await api.raw<{ jobs: Job[] }>('GET', '/v1/mall/jobs'); let j = jobs.find((x) => x.state === 'running');
  if (!j && new TextEncoder().encode(JSON.stringify(rows)).length > 850_000) throw new Error(tr('표가 너무 커요. 두 번에 나눠 올려 주세요.')); // 서버가 한 번에 받는 크기
  const mine = !j; if (!j) j = await api.raw<Job>('POST', '/v1/mall/jobs', { type, rows });
  while (j.state === 'running') { tick(tr('{0}/{1}줄 처리했어요').replace('{0}', String(j.done)).replace('{1}', String(j.total))); j = await api.raw<Job>('POST', `/v1/mall/jobs/${j.id}/step`, {}); }
  if (!mine) { toast('지난번에 하던 표를 마쳤어요. 이번 표를 다시 올려 주세요.'); return []; }
  const bad = new Map(j.failed.map((f) => [f.row, f.code])); return rows.map((_, i) => bad.has(i + 1) ? { row: i + 1, ok: false, code: bad.get(i + 1) } : { row: i + 1, ok: true });
}
function upload<T extends { row: number }>(title: string, note: string, read: (text: string) => { ok: T[]; bad: Bad[] }, send: (list: T[], tick: (t: string) => void) => Promise<BulkRow[]>, again: () => void) {
  ROWS.max = featureOn('malljobs') ? 2000 : 200;
  const file = h('input', { type: 'file', accept: '.csv,text/csv', class: 'inp', 'aria-label': title }), out = h('div', { role: 'status' });
  const list = (bad: Bad[]) => bad.length ? h('ul', { class: 'pe-bad' }, ...bad.slice(0, 50).map((b) => h('li', {}, `${b.row}번째 줄: ${tr(b.why)}`))) : null;
  file.onchange = () => void (async () => {
    const f = file.files?.[0]; if (!f) return; if (f.size > 1_000_000) { set(out, h('p', { class: 'ml-bad' }, '표가 너무 커요. 1MB까지 올릴 수 있어요.')); return; }
    try {
      const got = read(decodeCsv(await f.arrayBuffer()));
      set(out, list(got.bad), got.ok.length ? btn(`${got.ok.length}줄 넣기`, 'btn--block', async () => {
        const res = await send(got.ok, (t) => set(out, h('p', { role: 'status' }, t))), bad = res.flatMap((r) => r.ok ? [] : [{ row: got.ok[r.row - 1]?.row ?? r.row, why: CODES[r.code ?? ''] ?? '서버가 받지 않았어요. 이 줄을 다시 확인해 주세요.' }]);
        file.value = ''; set(out, h('p', {}, `${res.length - bad.length}줄을 넣었어요.`), list(bad)); again();
      }) : h('p', { class: 'muted' }, '넣을 수 있는 줄이 없어요.'));
    } catch (e) { set(out, h('p', { class: 'ml-bad' }, raw(tr((e as Error).message)))); }
  })();
  return openModal(h('div', { class: 'sheet' }, h('h2', {}, title), h('p', { class: 'muted' }, note), file, out), { label: title });
}
/** 최근 표 올리기: 진행, 넣은 줄, 못 넣은 줄. 멈춘 일은 이어 하기 */
function recentJobs(again: () => void): HTMLElement | null {
  if (!featureOn('malljobs')) return null;
  type Job = { id: string; type: string; total: number; done: number; ok: number; failed: { row: number; code: string }[]; state: string; at: string };
  const box = h('div', { class: 'ml-jobs' }), load = () => void api.raw<{ jobs: Job[] }>('GET', '/v1/mall/jobs').then(({ jobs }) => set(box, ...(jobs.length ? [h('b', {}, '최근 표 올리기'), h('ul', { class: 'ml-lines' }, ...jobs.map((j) => h('li', {}, h('div', {},
    h('span', {}, raw(`${new Date(j.at.replace(' ', 'T') + 'Z').toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' })} · `), tr(j.type === 'items' ? '상품 표' : '송장 표'), ' · ', tr('{0}/{1}줄 넣음').replace('{0}', String(j.ok)).replace('{1}', String(j.total))),
    j.failed.length ? h('details', { class: 'ml-bad' }, h('summary', {}, tr('못 넣은 줄 {0}개 보기').replace('{0}', String(j.failed.length))), h('small', {}, j.failed.slice(0, 50).map((f) => `${f.row}(${tr(CODES[f.code] ?? f.code)})`).join(', ') + (j.failed.length > 50 ? ' …' : ''))) : null),
    j.state === 'running' ? btn('이어 하기', 'btn--sm', async () => { let x = j; while (x.state === 'running') x = await api.raw<Job>('POST', `/v1/mall/jobs/${x.id}/step`, {}); toast('표를 마쳤어요.'); load(); again(); }) : null)))] : [])), () => box.remove());
  load(); return box;
}
export const itemTools = (d: Mine, again: () => void) => h('div', { class: 'ml-qty' }, recentJobs(again), btn('상품 표 받기', 'btn--ghost btn--sm', () => down(tr('상품'), itemRows(d.products))),
  btn('상품 표 올리기', 'btn--ghost btn--sm', () => { upload('상품 표 올리기', '상품 표를 받아 고친 뒤 올려 주세요. 번호가 있는 줄은 그 상품을 고치고, 번호를 비운 줄은 임시 저장 상품으로 만들어요. 옵션이 있는 상품의 재고는 상품 고치기에서 바꿔요.', (t) => readItems(t, d.products), async (l, tick) => sendRows('items', l.map((x) => x.item), tick), again); }));
export const orderTools = (d: Mine, again: () => void, ships: boolean) => h('div', { class: 'ml-qty' }, btn('주문 표 받기', 'btn--ghost btn--sm', () => down(tr('주문'), heads(orderRows(d.orders, Object.fromEntries(Object.entries(ORDER_STATUS).map(([k, v]) => [k, tr(v)])))))),
  ...(ships ? [btn('보낼 주문 표 받기', 'btn--ghost btn--sm', () => down(tr('송장'), shipRows(d.orders))), btn('송장 표 올리기', 'btn--ghost btn--sm', () => { upload('송장 표 올리기', '보낼 주문 표를 받아 택배사와 송장번호를 적어 올려 주세요. 엑셀에서는 송장번호 칸을 글자로 바꾼 뒤 적어 주세요.', (t) => readShips(t, d.orders), async (l, tick) => sendRows('shipments', l.map(({ id, carrier, no }) => ({ id, carrier, no })), tick), again); })] : []));

export function partialButton(o: MallOrder, shop: Shop, again: () => void): HTMLElement | null {
  if (!['placed', 'accepted'].includes(o.status) || o.lines.some((l) => typeof l.key !== 'string') || (o.lines.length === 1 && o.lines[0]!.qty < 2)) return null;
  return btn('일부만 취소', 'btn--ghost', () => {
    const which = h('select', { class: 'inp', 'aria-label': '취소할 상품' }, ...o.lines.map((l, i) => h('option', { value: i }, raw(`${l.name} × ${l.qty}`)))), n = h('input', { class: 'inp', type: 'number', min: 1, value: 1, inputmode: 'numeric', 'aria-label': '몇 개를 취소할까요?' }), out = h('p', { role: 'status' });
    /** 할인권을 쓴 주문은 할인 조건이 걸려 있어 서버가 셈한다. 셈하지 못하면 취소할 수 없다 */
    const now = async () => { const qty = Math.floor(Number(n.value)), l = o.lines[Number(which.value)]!; return !o.off ? afterPartial(o, Number(which.value), qty, shop) : qty > 0 && qty <= l.qty ? mall.partialTotal(o.id, l.itemId, l.key!, qty).then((r) => r.total, () => null) : null; };
    let asked = 0; const draw = async () => { const my = ++asked, v = await now(); if (my === asked) out.textContent = v !== null ? tr(`취소하면 받을 돈은 ${fmtWon(v)}이에요.`) : tr(o.off ? '할인권을 쓴 주문이라 이만큼은 취소할 수 없어요. 손님과 이야기한 뒤 전체를 취소해 주세요.' : '이만큼은 취소할 수 없어요. 수량을 확인해 주세요.'); }; which.onchange = n.oninput = () => void draw(); void draw();
    const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '일부만 취소'), which, h('label', { class: 'field' }, '몇 개를 취소할까요?', n), out, h('p', { class: 'muted' }, '먼저 손님에게 알려 주세요. 취소한 만큼 재고가 돌아와요. 되돌릴 수 없어요.'), btn('취소하기', 'btn--block', async () => {
      const v = await now(), l = o.lines[Number(which.value)]!; if (v === null) throw new Error('이만큼은 취소할 수 없어요. 수량을 확인해 주세요.');
      await mall.partial(o.id, { itemId: l.itemId, key: l.key!, qty: Math.floor(Number(n.value)), expectTotal: v }); m.close(); toast('일부를 취소했어요.'); again();
    })), { label: '일부만 취소' });
  });
}
