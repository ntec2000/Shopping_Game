/** 톡 가게 주문을 주문 서버(docs/API-ORDERS.md)와 맞추는 규칙. 주소, 전화번호, 요청 글은 보내지 않는다 */
import { REASONS } from './parcel.ts';
import { type Answer, type Book, type Deal, type State } from './shop.ts';
import { channelOf } from './shop-center.ts';

export interface Line { goods: string; name: string; price: number; qty: number }
export interface NewOrder { shop: string; channel: ReturnType<typeof channelOf>; lines: Line[]; tip: number; total: number; at?: number; until?: number; gift?: string }
/** to: 선물 받을 사람. 선물은 받을 사람을 고른 뒤에 만든다 */
export function orderBody(b: Book, shop: string, to?: string, dep?: number): NewOrder {
  const channel = channelOf(b), unit = b.price / b.qty, name = b.title.slice(0, 40).trim(), end = b.stay?.end ?? 0;
  const lines = b.dlv ? b.dlv.items.map((i) => ({ goods: i.name, name: i.name, price: i.price, qty: i.qty })) : [{ goods: name, name, ...(channel !== 'gift' && Number.isInteger(unit) && b.qty <= 20 ? { price: unit, qty: b.qty } : { price: b.price, qty: 1 }) }];
  return { shop, channel, lines, tip: b.dlv?.tip ?? 0, total: b.price, ...(!b.dlv && channel !== 'gift' && { at: b.start, ...(end > b.start && { until: end }) }), ...(to && { gift: to }), ...(dep && { deposit: dep }) };
}
export type Step = [act: 'accept' | 'reject' | 'cancel' | 'cook' | 'ship' | 'done' | 'return' | 'approve' | 'deny', body: Record<string, string>];
/** 서버의 상태를 대화방의 상태까지 옮기는 순서. 앞에서 놓친 것도 함께 따라잡는다. 내가 할 수 있는 일만 돌려준다 */
export function stepsTo(now: string, buyer: boolean, b: Book, state: State, ans?: Answer): Step[] {
  const ch = channelOf(b), out: Step[] = [], open = now === 'placed' || now === 'accepted';
  if (buyer) {
    return now === 'done' && state === 'done' && b.back && !b.back.swap && ans?.back !== 'no' ? [['return', { reason: REASONS[b.back.why] }]] : [];
  }
  if (state === 'no') return now === 'placed' ? [['reject', {}]] : now === 'accepted' || now === 'cooking' ? [['cancel', {}]] : [];
  if (now === 'returning') return ans?.back ? [ans.back === 'ok' ? ['approve', {}] : ['deny', { reason: '가게가 받아들이기 어렵다고 답했어요' }]] : [];
  if (now === 'placed' && ['yes', 'cook', 'out', 'done'].includes(state)) out.push(['accept', {}]);
  if (state === 'cook' && open && ch === 'delivery') out.push(['cook', {}]);
  if ((state === 'out' || state === 'done') && (open || now === 'cooking') && b.dlv) { const no = ans?.courier && ans.no ? { carrier: ans.courier, no: ans.no } : null; if (no || ch === 'delivery') out.push(['ship', no ?? {}]); }
  if (state === 'done' && (open || now === 'cooking' || now === 'shipped')) out.push(['done', {}]);
  return out;
}

/* ── 서버가 세는 특가와 예약 자리 (docs/API-DESIGN.md) ── */
const HOUR = 3_600_000, DAY = 24 * HOUR, KST = 9 * HOUR;
/** 서버에 올린 특가는 서버가 준 번호를 그대로 쓴다. 앱이 만든 번호에는 점이 들어 있어 겹치지 않는다 */
export const onServer = (id: string) => /^[a-f0-9]{32}$/.test(id);
/** 서버에 올릴 특가. 수량 제한이 없는 특가와 방문하는 공동구매는 지금처럼 가게 화면에서만 센다 */
export function dealBody(shop: string, d: Deal, cat: string, area: string) {
  if (d.now < 1 || d.now >= d.was || !(d.goal ? d.way === 'pickup' : d.left > 0)) return null;
  const stock = d.goal ? 10_000 : d.left, perPerson = Math.min(20, stock, Math.floor(1_000_000_000 / d.was));
  return { shop, kind: d.goal ? 'group' as const : cat === 'truck' ? 'truck' as const : 'sale' as const, title: d.title, was: d.was, steps: d.goal ? [{ goal: d.goal, now: d.now }, ...(d.steps ?? [])] : [{ goal: 1, now: d.now }], stock, perPerson, until: d.until, area, cat };
}
export interface Slot { at: number; capacity: number; left: number; unit: 'hour' | 'day' | 'night' }
export interface Span { unit: Slot['unit']; at: number; until: number; n: number; qty: number }
/** 자리를 세는 단위에 맞춘 예약 구간. 맛집과 이용권은 한 시간, 렌터카는 하루, 숙소는 하룻밤 */
export function slotSpan(b: Pick<Book, 'start' | 'qty' | 'way' | 'deal' | 'svc' | 'stay' | 'dlv'>): Span | null {
  if (b.way !== 'visit' || b.deal || b.svc || b.dlv) return null;
  const k = b.stay?.kind, unit = k === 'stay' ? 'night' : k === 'car' ? 'day' : 'hour', step = unit === 'hour' ? HOUR : DAY, n = unit === 'hour' ? 1 : b.qty, at = Math.floor((b.start + KST) / step) * step - KST;
  return { unit, at, until: at + n * step, n, qty: unit === 'hour' ? b.qty : 1 };
}
/** 구간 전체에 남은 자리. 하나라도 열리지 않은 때가 있으면 0 */
export const slotLeft = (l: readonly Slot[], s: Span) => { const x = l.filter((y) => y.at >= s.at && y.at < s.until); return x.length === s.n ? Math.min(...x.map((y) => y.left)) : 0; };
/** 자리가 있는 상품의 주문: 구간과 수량을 자리에 맞춘다. 합계는 그대로다 */
export const slotted = (o: NewOrder, s: Span): NewOrder => ({ ...o, at: s.at, until: s.until, lines: [{ goods: o.lines[0]!.goods, name: o.lines[0]!.name, price: o.total / s.qty, qty: s.qty }] });
/** 사장님이 여는 자리들의 시작 시각. 날짜는 한국 날짜, 끝나는 날도 넣는다 */
export function slotTimes(unit: Slot['unit'], from: string, to: string, h1 = 0, h2 = 24): number[] {
  const a = Date.parse(`${from}T00:00:00+09:00`), b = Date.parse(`${to}T00:00:00+09:00`), out: number[] = [];
  for (let d = a; d <= b && out.length <= 200; d += DAY) if (unit !== 'hour') out.push(d); else for (let h = h1; h < h2; h++) out.push(d + h * HOUR);
  return out;
}
