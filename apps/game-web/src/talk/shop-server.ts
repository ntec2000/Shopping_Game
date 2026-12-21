/** 톡 가게 주문을 주문 서버에도 남긴다. 서버가 이 기능을 켜지 않았으면 아무것도 하지 않고, 대화방의 주문은 언제나 그대로 된다 */
import { api } from '../api/index.ts';
import { ApiFailure } from '../api/types.ts';
import { featureOn, loadFeatures } from '../ui/features.ts';
import { channelOf } from './app/shop-center.ts';
import { orderBody, stepsTo } from './app/shop-sync.ts';
import { CATS, readShop, SHOP, type Book } from './app/shop.ts';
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
  try {
    if (!await on()) return;
    const sid = readShop(await c.call<unknown>('GET', `/rooms/${encodeURIComponent(b.shop)}/state/${SHOP}/`))?.sid; if (!sid) return;
    return (await api.raw<Row>('POST', '/v1/shop-orders', orderBody(b, sid, to, featureOn('pay') ? b.dep : undefined))).id;
  } catch (e) { if (e instanceof ApiFailure && (e.code === 'ORDER_LIMIT' || e.code === 'GIFT_HIDDEN')) throw e; }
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
