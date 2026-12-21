/** 배송 주문: 단계, 배송비, 버튼. 값과 단계는 서버(MallShipping.php)가 다시 정한다. 서버에는 우편번호만 가고 자세한 주소는 가게와의 1:1 대화로 보낸다 */
import { COURIERS, cleanNo, isCourier, isNo, REASONS, trackUrl } from '../talk/app/parcel.ts';
import type { Ship, Shop } from './product.ts';
import type { MallOrder } from './api.ts';

export interface Shipping { zip: string; zone: 'basic' | 'jeju' | 'island'; base: number; surcharge: number; total: number; parcel?: { carrier: string; no: string }; receivedAt?: number; reason?: string }
export const BACK_MS = 7 * 86_400_000;
export const isZip = (v: string) => /^\d{5}$/.test(v);
/** 쿠폰까지 뺀 상품 값으로 센다. 무료 기준은 기본 배송비에만 쓴다 */
export function shipFee(s: Ship, zip: string, goods: number): Shipping {
  const zone = s.islandZips.includes(zip) ? 'island' : zip.startsWith('63') ? 'jeju' : 'basic', base = s.freeFrom > 0 && goods >= s.freeFrom ? 0 : s.base, surcharge = zone === 'basic' ? 0 : s[zone];
  return { zip, zone, base, surcharge, total: base + surcharge };
}
const SHOP: Record<string, Record<string, string>> = { placed: { accept: 'accepted', cancel: 'canceled' }, accepted: { ship: 'shipped', cancel: 'canceled' }, returning: { approve: 'returned', deny: 'delivered' }, exchanging: { reship: 'shipped', deny: 'delivered' } };
const USER: Record<string, Record<string, string>> = { placed: { cancel: 'canceled' }, accepted: { cancel: 'canceled' }, shipped: { receive: 'delivered' }, delivered: { return: 'returning', exchange: 'exchanging' } };
export const LABEL: Record<string, string> = { accept: '주문 받기', cancel: '취소', ship: '송장 넣기', approve: '반품 받아 주기', deny: '거절', reship: '교환 상품 보내기', receive: '잘 받았어요', return: '반품 신청', exchange: '교환 신청' };
export const nextOf = (by: 'shop' | 'user', status: string, action: string): string | undefined => (by === 'shop' ? SHOP : USER)[status]?.[action];
export function shipActions(by: 'shop' | 'user', o: { status: string; shipping?: Shipping | null }, now: number): string[] {
  if (by === 'user' && o.status === 'delivered' && now - (o.shipping?.receivedAt ?? 0) > BACK_MS) return [];
  return Object.keys((by === 'shop' ? SHOP : USER)[o.status] ?? {});
}
/** 버튼마다 서버가 받는 칸 */
export const needs = (action: string) => ['ship', 'reship'].includes(action) ? 'parcel' : ['return', 'exchange', 'deny'].includes(action) ? 'reason' : '';
export function parcelBody(carrier: string, text: string) {
  const no = cleanNo(text);
  if (!isCourier(carrier)) throw new Error('택배사를 골라 주세요.');
  if (!isNo(no)) throw new Error('송장번호는 숫자 8자리부터 14자리까지예요.');
  return { carrier, no };
}
export const track = (p?: { carrier: string; no: string }) => p && isCourier(p.carrier) && isNo(p.no) ? { name: COURIERS[p.carrier][0], url: trackUrl(p.carrier, p.no) } : null;
export { COURIERS, REASONS };
/** 일부만 취소한 뒤의 합계. 할인권을 쓴 주문은 어떤 할인권인지 화면이 몰라 셈하지 않는다 */
export function afterPartial(o: MallOrder, i: number, qty: number, shop: Pick<Shop, 'shipping'>): number | null {
  const l = o.lines[i]; if (!l || o.off || qty < 1 || qty > l.qty || (o.lines.length === 1 && qty === l.qty)) return null;
  const goods = o.lines.reduce((n, x) => n + x.sum, 0) - qty * l.unit; if (!o.shipping) return goods;
  if (!shop.shipping) return null; const total = goods + shipFee(shop.shipping, o.shipping.zip, goods).base + o.shipping.surcharge; return total > o.total ? null : total;
}
