/** 미리보기용 주문. 서버 규칙(Orders.php)의 겉모양만 흉내 낸다 */
import type { Store } from './types.ts';

interface Row { id: string; storeId: string; storeName: string; summary: string; lines: { itemId: string; name: string; unit: number; qty: number; sum: number }[]; total: number; pickupAt: string; pickupCode: string; status: string; createdAt: string }
const rows: Row[] = [];
const no = (status: number, code: string, message: string) => Object.assign(new Error(message), { status, code });

export function ordersMock(method: string, path: string, body: Record<string, unknown>, stores: readonly Store[], now = Date.now()): unknown {
  if (method === 'GET') return { rows };
  const id = /^\/v1\/orders\/([\w-]+)\/cancel$/.exec(path)?.[1];
  if (id) {
    const o = rows.find((x) => x.id === id);
    if (!o || !['placed', 'accepted'].includes(o.status)) throw no(409, 'BAD_STATUS', '이 상태에서는 처리할 수 없어요');
    o.status = 'canceled'; return o;
  }
  const s = stores.find((x) => x.id === body.storeId), input = body.lines as { itemId: string; qty: number }[];
  if (!s) throw no(404, 'NOT_FOUND', '주문할 수 없는 매장이에요');
  const lines = input.map(({ itemId, qty }) => { const i = s.items.find((x) => x.id === itemId); if (!i) throw no(404, 'NOT_FOUND', '이 매장의 상품이 아니에요'); return { itemId, name: i.name, unit: i.price, qty, sum: i.price * qty }; });
  const total = lines.reduce((a, l) => a + l.sum, 0);
  if (total !== body.expectTotal) throw no(409, 'PRICE_CHANGED', '상품 금액이 달라졌어요. 다시 확인해 주세요');
  const o: Row = { id: crypto.randomUUID(), storeId: s.id, storeName: s.name, summary: lines[0]!.name, lines, total, pickupAt: String(body.pickupAt), pickupCode: String(Math.floor(Math.random() * 10_000)).padStart(4, '0'), status: 'placed', createdAt: new Date(now).toISOString() };
  rows.unshift(o); return o;
}
