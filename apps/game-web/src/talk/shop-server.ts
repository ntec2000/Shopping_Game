/** 톡 가게 주문을 주문 서버에도 남긴다. 서버가 이 기능을 켜지 않았으면 아무것도 하지 않고, 대화방의 주문은 언제나 그대로 된다 */
import { api } from '../api/index.ts';
import { ApiFailure } from '../api/types.ts';
import { featureOn, loadFeatures } from '../ui/features.ts';
import { channelOf } from './app/shop-center.ts';
import { dealBody, onServer, orderBody, slotSpan, slotted, stepsTo, type Slot } from './app/shop-sync.ts';
import { KitError, kitError } from './kit/errors.ts';
import { CATS, readShop, SHOP, type Book, type Deal } from './app/shop.ts';
import { stateOf, type MatrixClient } from './matrix.ts';
import type { Order } from './shop-order.ts';

interface Row { id: string; channel: string; state: string; total: number }
const on = async () => { await loadFeatures(); return featureOn('shoporders'); }, url = (id: string, act = '') => `/v1/shop-orders/${id}${act && `/${act}`}`;

/** 사장님: 가게를 한 번 등록하고 받은 번호를 가게 정보에 적는다. 손님은 그 번호로 주문한다 */
export async function register(c: MatrixClient, room: string, name: string): Promise<string | undefined> {
  if (!await on()) return; const r = c.rooms.get(room), s = r && readShop(stateOf(r, SHOP)); if (!s) return; if (s.sid) return s.sid;
  const { shop } = await api.raw<{ shop: string }>('POST', '/v1/talk-shops', { room, name, biz: s.biz || CATS[s.cat] });
  await c.setState(room, SHOP, { ...readShop(stateOf(c.rooms.get(room)!, SHOP)), sid: shop }); return shop;
}
const hidden = new Map<string, Promise<Set<string>>>();
/** 관리자가 선물 목록에서 뺀 상품 이름 */
export const hiddenGifts = (sid: string) => { let p = hidden.get(sid); if (!p) hidden.set(sid, p = on().then(async (y) => new Set(y ? (await api.raw<{ goods: string[] }>('GET', `/v1/shop-orders/hidden-gifts?shop=${sid}`)).goods : [])).catch(() => { hidden.delete(sid); return new Set<string>(); })); return p; };
/** 손님: 주문을 만들고 번호를 받는다. 가게가 등록하지 않았거나 서버가 쉬면 번호 없이 대화방에만 남긴다 */
export async function open(c: MatrixClient, b: Book, to?: string): Promise<string | undefined> {
  const held = !!b.deal && onServer(b.deal) && featureOn('shopdeals'); // 서버가 센 특가는 그 번호로 주문해야 거절할 때 수량이 돌아간다
  try {
    if (!await on()) return;
    const sid = readShop(await c.call<unknown>('GET', `/rooms/${encodeURIComponent(b.shop)}/state/${SHOP}/`))?.sid; if (!sid) return;
    const body = { ...orderBody(b, sid, to, featureOn('pay') ? b.dep : undefined), ...(held && { deal: b.deal }) }, span = featureOn('slots') ? slotSpan(b) : null, open = span && (await slots(sid, b.title)).length;
    if (open && span.qty > 20) throw kitError('limit', '자리를 세는 예약은 한 번에 20명까지예요.');
    return (await api.raw<Row>('POST', '/v1/shop-orders', open ? slotted(body, span) : body)).id;
  } catch (e) {
    if (e instanceof KitError) throw e;
    if (e instanceof ApiFailure && (e.code === 'FULL' || e.code === 'SLOT')) throw kitError('expired', '그때는 남은 자리가 없어요. 다른 날짜나 시간을 골라 주세요.');
    if (e instanceof ApiFailure && (e.code === 'ORDER_LIMIT' || e.code === 'GIFT_HIDDEN')) throw e;
    if (held) throw kitError('wait', '특가 주문을 서버에 넣지 못했어요. 잠시 뒤 다시 눌러 주세요.'); // 특가는 일반 주문으로 넘기지 않는다
  }
}
/** 손님이 취소할 때. 연결이 끊겼으면 취소를 멈춘다. 이미 끝난 주문이면 그대로 둔다 */
export async function cancel(oid: string) {
  if (!await on()) return;
  try { await api.raw('POST', url(oid, 'cancel')); } catch (e) { if (!(e instanceof ApiFailure) || !e.status || e.status >= 500) throw e; }
}
/** 대화방의 상태대로 서버를 옮긴다. 손님이 적은 번호는 믿지 않는다: 길과 금액이 같고, 한 주문에만 쓰인 번호라야 한다 */
export async function follow(c: MatrixClient, list: readonly Order[], all: readonly Order[]) {
  if (!list.some((o) => o.mine.order === 'book' && o.mine.oid) || !await on()) return;
  const uses = new Map<string, number>(); for (const o of all) if (o.mine.order === 'book' && o.mine.oid) uses.set(o.mine.oid, (uses.get(o.mine.oid) ?? 0) + 1);
  const rows = new Map<string, Row>(), buyer = list[0]!.who === c.session.userId;
  if (list.length > 1) for (const r of (await api.raw<{ orders: Row[] }>('GET', `/v1/shop-orders?as=${buyer ? 'buyer' : 'seller'}`)).orders) rows.set(r.id, r); // shortcut: 최근 50건만 따라잡는다, 하루 주문이 그보다 많아지면 before로 더 읽는다
  for (const o of list) {
    const b = o.mine, t = o.theirs; if (b.order !== 'book' || !b.oid || uses.get(b.oid) !== 1) continue;
    const r = list.length > 1 ? rows.get(b.oid) : await api.raw<Row>('GET', url(b.oid)); if (!r || r.total !== b.price || r.channel !== channelOf(b)) continue;
    for (const [act, body] of stepsTo(r.state, buyer, b, o.state, t && t.order !== 'quote' && t.order !== 'told' ? t : undefined)) await api.raw('POST', url(b.oid, act), body);
  }
}

/* ── 서버가 세는 일 (docs/API-DESIGN.md) ── */
export interface Live { id: string; state: 'open' | 'closed' | 'failed'; was: number; joined: number; goal: number; left: number; now: number; next: { goal: number; now: number } | null; until: number; mine: number }
const dealUrl = (id: string, act = '') => `/v1/shop-deals/${id}${act && `/${act}`}`;
/** 특가를 서버에 올리고 서버 번호를 받는다. 서버가 세지 않는 특가면 그대로 둔다 */
export async function putDeal(sid: string | undefined, d: Deal, cat: string, area: string): Promise<Deal> {
  if (!sid || !await on() || !featureOn('shopdeals')) return d; const body = dealBody(sid, d, cat, area);
  return body ? { ...d, id: (await api.raw<Live>('POST', '/v1/shop-deals', body)).id } : d;
}
export const deal = (id: string) => api.raw<Live>('GET', dealUrl(id));
export const dealAct = (id: string, act: 'join' | 'leave' | 'close', qty?: number) => api.raw<Live>('POST', dealUrl(id, act), qty ? { qty } : {});
/** 마감한 공동구매를 정해진 값으로 주문한다. 앞서 만든 주문이 있으면 그 번호를 돌려준다 */
export async function orderDeal(shop: string, id: string): Promise<string> {
  try { return (await api.raw<Row>('POST', '/v1/shop-orders', { shop, channel: 'pickup', deal: id })).id; } catch (e) {
    const old = e instanceof ApiFailure && e.code === 'DEAL_UNAVAILABLE' ? (await api.raw<{ orders: (Row & { lines?: { goods: string }[] })[] }>('GET', '/v1/shop-orders?as=buyer')).orders.find((o) => o.state === 'placed' && o.lines?.[0]?.goods === id) : undefined;
    if (old) return old.id; throw e;
  }
}
/** 오늘부터 92일 안에 열어 둔 자리 */
export async function slots(shop: string, goods: string): Promise<Slot[]> {
  const from = Math.floor(Date.now() / 3_600_000) * 3_600_000 - 86_400_000;
  return (await api.raw<{ slots: Slot[] }>('GET', `/v1/shop-slots?${new URLSearchParams({ shop, goods, from: String(from), to: String(from + 93 * 86_400_000) })}`)).slots;
}
export const putSlot = (shop: string, goods: string, unit: Slot['unit'], at: number, capacity: number) => api.raw<Slot>('POST', '/v1/shop-slots', { shop, goods, unit, at, capacity });
/** 2분 동안만 쓰는 QR 번호. 서버가 쉬거나 아직 확정 전이면 null */
export async function qrCode(oid: string | undefined): Promise<{ code: string; expiresAt: number } | null> { if (!oid || !await on() || !featureOn('shopqr')) return null; return api.raw<{ code: string; expiresAt: number }>('POST', url(oid, 'code'), {}).catch(() => null); }
/** 손님의 QR 번호로 내 가게의 주문을 찾는다 */
export async function checkQr(sids: readonly string[], code: string): Promise<string | null> {
  for (const shop of sids) try { return (await api.raw<Row>('POST', '/v1/shop-orders/check', { shop, code })).id; } catch (e) { if (!(e instanceof ApiFailure) || e.status !== 404) throw e; }
  return null;
}
/** 별점을 서버에도 남긴다. 한 주문에 한 번이고, 못 남겨도 가게 화면의 후기는 그대로다 */
export async function rate(oid: string | undefined, stars: number, text: string) { if (oid && await on() && featureOn('shopreviews')) await api.raw('POST', url(oid, 'review'), { stars, text }).catch(() => {}); }
/** 손님이 지운 후기의 별점을 서버에서도 지운다. 못 지우면 알려서 다시 누르게 한다. 404는 내 주문이 아니라는 뜻(쇼핑에 로그인하지 않았을 때) */
export async function unrate(oid: string | undefined) { if (oid && await on() && featureOn('shopreviews')) await api.raw('POST', url(oid, 'review/remove'), {}).catch((e) => { throw e instanceof ApiFailure && (e.status === 404 || e.status === 401) ? kitError('wait', '쇼핑에 로그인한 뒤 다시 지워 주세요. 그래야 별점도 함께 지워져요.') : e; }); }
