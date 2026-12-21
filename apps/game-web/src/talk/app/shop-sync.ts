/** 톡 가게 주문을 주문 서버(docs/API-ORDERS.md)와 맞추는 규칙. 주소, 전화번호, 요청 글은 보내지 않는다 */
import { REASONS } from './parcel.ts';
import { type Answer, type Book, type State } from './shop.ts';
import { channelOf } from './shop-center.ts';

export interface Line { goods: string; name: string; price: number; qty: number }
export interface NewOrder { shop: string; channel: ReturnType<typeof channelOf>; lines: Line[]; tip: number; total: number; at?: number; until?: number; gift?: string }
/** to: 선물 받을 사람. 선물은 받을 사람을 고른 뒤에 만든다 */
export function orderBody(b: Book, shop: string, to?: string): NewOrder {
  const channel = channelOf(b), unit = b.price / b.qty, name = b.title.slice(0, 40).trim(), end = b.stay?.end ?? 0;
  const lines = b.dlv ? b.dlv.items.map((i) => ({ goods: i.name, name: i.name, price: i.price, qty: i.qty })) : [{ goods: name, name, ...(channel !== 'gift' && Number.isInteger(unit) && b.qty <= 20 ? { price: unit, qty: b.qty } : { price: b.price, qty: 1 }) }];
  return { shop, channel, lines, tip: b.dlv?.tip ?? 0, total: b.price, ...(!b.dlv && channel !== 'gift' && { at: b.start, ...(end > b.start && { until: end }) }), ...(to && { gift: to }) };
}
export type Step = [act: 'accept' | 'reject' | 'cancel' | 'cook' | 'ship' | 'done' | 'return' | 'approve' | 'deny', body: Record<string, string>];
/** 서버의 상태를 대화방의 상태까지 옮기는 순서. 앞에서 놓친 것도 함께 따라잡는다. 내가 할 수 있는 일만 돌려준다 */
export function stepsTo(now: string, buyer: boolean, b: Book, state: State, ans?: Answer): Step[] {
  const ch = channelOf(b), out: Step[] = [], open = now === 'placed' || now === 'accepted';
  if (buyer) {
    if (state === 'no') return now === 'accepted' ? [['cancel', {}]] : []; // 받은 주문을 가게가 무르면 서버에서는 손님만 거둘 수 있다
    return now === 'done' && state === 'done' && b.back && !b.back.swap && ans?.back !== 'no' ? [['return', { reason: REASONS[b.back.why] }]] : [];
  }
  if (state === 'no') return now === 'placed' ? [['reject', {}]] : [];
  if (now === 'returning') return ans?.back ? [ans.back === 'ok' ? ['approve', {}] : ['deny', { reason: '가게가 받아들이기 어렵다고 답했어요' }]] : [];
  if (now === 'placed' && ['yes', 'cook', 'out', 'done'].includes(state)) out.push(['accept', {}]);
  if (state === 'cook' && open && ch === 'delivery') out.push(['cook', {}]);
  if ((state === 'out' || state === 'done') && (open || now === 'cooking') && b.dlv) { const no = ans?.courier && ans.no ? { carrier: ans.courier, no: ans.no } : null; if (no || ch === 'delivery') out.push(['ship', no ?? {}]); }
  if (state === 'done' && (open || now === 'cooking' || now === 'shipped')) out.push(['done', {}]);
  return out;
}
