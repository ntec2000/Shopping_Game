/** 가게 줄서기(1:1): 서버에만 두고, 손님은 내 번호·앞 팀 수만, 가게는 번호·인원만 본다. 스위치 mallqueue */
import { api } from '../api/index.ts';
import { h, set, toast, tr } from '../ui/dom.ts';
import { btn } from './ui.ts';

export interface Ticket { no: number; party: number; status: 'waiting' | 'called'; ahead: number }
export interface QueueRow { id: number; no: number; party: number; status: 'waiting' | 'called'; at: number }
const q = {
  mine: (shop: string) => api.raw<{ ticket: Ticket | null }>('GET', `/v1/mall/queue/${shop}`),
  join: (shop: string, party: number) => api.raw<{ ticket: Ticket }>('POST', `/v1/mall/queue/${shop}`, { party }),
  leave: (shop: string) => api.raw('POST', `/v1/mall/queue/${shop}/leave`, {}),
  list: () => api.raw<{ open: boolean; rows: QueueRow[] }>('GET', '/v1/mall/queue'),
  act: (id: number, action: 'call' | 'seat' | 'skip') => api.raw('POST', `/v1/mall/queue/item/${id}`, { action }),
};
/** 화면에 붙어 있는 동안만 20초마다 다시 본다 */
const every = (el: HTMLElement, f: () => void) => { const t = setInterval(() => { if (!el.isConnected) clearInterval(t); else if (!document.hidden) f(); }, 20_000); };

/** 손님: 가게 화면의 줄서기 칸 */
export function queueBox(shop: string): HTMLElement {
  const box = h('section', { class: 'sheet mq' }, h('h2', {}, '줄서기'), h('p', { class: 'muted' }, '불러오는 중'));
  const draw = (t: Ticket | null) => {
    if (t) { set(box, h('h2', {}, '줄서기'), h('p', { class: 'mq-no', role: 'status' }, h('b', { class: 'num' }, `${t.no}`), tr('번')),
      h('p', {}, t.status === 'called' ? tr('차례예요. 지금 들어오세요') : t.ahead ? tr('앞에 {0}팀 기다려요').replace('{0}', String(t.ahead)) : tr('다음 차례예요')),
      btn('줄에서 나가기', 'btn--ghost btn--block', async () => { await q.leave(shop); toast('줄에서 나왔어요.'); draw(null); })); return; }
    const party = h('select', { class: 'inp', 'aria-label': '몇 명' }, ...Array.from({ length: 10 }, (_, i) => h('option', { value: String(i + 1) }, tr('{0}명').replace('{0}', String(i + 1))))) as HTMLSelectElement;
    set(box, h('h2', {}, '줄서기'), h('p', { class: 'muted' }, '앱으로 줄을 서면 내 차례를 알려 드려요. 내 이름과 전화번호는 가게에 가지 않아요.'), party,
      btn('줄 서기', 'btn--block', async () => { draw((await q.join(shop, Number(party.value))).ticket); }));
  };
  const load = () => q.mine(shop).then((r) => draw(r.ticket), () => box.remove());
  void load(); every(box, () => void load()); return box;
}

/** 가게 주인: 오늘 줄 */
export function queueDesk(): HTMLElement {
  const box = h('section', { class: 'sheet mq' }, h('h3', {}, '오늘 줄'), h('p', { class: 'muted' }, '불러오는 중'));
  const load = async () => {
    let r: { open: boolean; rows: QueueRow[] }; try { r = await q.list(); } catch { box.remove(); return; }
    const act = (x: QueueRow, a: 'call' | 'seat' | 'skip') => async () => { await q.act(x.id, a); await load(); };
    set(box, h('h3', {}, '오늘 줄'), r.open ? null : h('p', { class: 'notice' }, '지금은 줄을 받지 않아요. 가게 정보에서 줄서기를 켜 주세요.'),
      r.rows.length ? h('ul', { class: 'mq-rows' }, ...r.rows.map((x) => h('li', {}, h('b', { class: 'num' }, `${x.no}`), h('span', {}, tr('{0}명').replace('{0}', String(x.party)), x.status === 'called' ? h('em', {}, ' · ', tr('부름')) : null),
        h('span', { class: 'cta-row' }, x.status === 'waiting' ? btn('부르기', 'btn--sm', act(x, 'call')) : btn('다시 부르기', 'btn--ghost btn--sm', act(x, 'call')), btn('들어옴', 'btn--ghost btn--sm', act(x, 'seat')), btn('건너뛰기', 'btn--ghost btn--sm', act(x, 'skip')))))) : h('p', { class: 'muted' }, '기다리는 손님이 없어요.'));
  };
  void load(); every(box, () => { if (!box.contains(document.activeElement)) void load(); }); return box;
}
