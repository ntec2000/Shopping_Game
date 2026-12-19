/**
 * 쇼핑몰: 상품 목록·상세·옵션·장바구니·주문서.
 * 결제는 PG(카드·간편결제) 계약·연동 전까지 막아 둔다 → 지금 주문은 "매장에서 결제·수령(픽업 예약)"만.
 * 금액은 모두 원 단위 정수. 할인권은 주문 금액보다 클 수 없고, 한 주문에 1장.
 */
import { kitError } from '../kit/errors.ts';

export interface Option { id: string; name: string; extra: number; stock: number }
export interface Product { id: string; storeId: string; name: string; price: number; salePrice?: number; options: Option[]; stock: number; maxPerOrder: number; active: boolean; adult?: boolean }
export interface CartLine { productId: string; optionId?: string; qty: number }
export const PAYMENT_ENABLED = false; // PG 연동 후 서버 설정으로 켠다

export const unitPrice = (p: Product, o?: Option) => (p.salePrice && p.salePrice < p.price ? p.salePrice : p.price) + (o?.extra ?? 0);
export function addToCart(cart: readonly CartLine[], p: Product, qty: number, optionId?: string): CartLine[] {
  if (!p.active) throw kitError('expired', '판매가 끝난 상품이에요');
  const opt = optionId ? p.options.find((o) => o.id === optionId) : undefined;
  if (p.options.length && !opt) throw kitError('required', '옵션을 골라 주세요');
  const cur = cart.find((l) => l.productId === p.id && l.optionId === optionId);
  const total = (cur?.qty ?? 0) + qty;
  if (!Number.isInteger(qty) || qty < 1) throw kitError('invalid', '수량이 맞지 않아요');
  if (total > p.maxPerOrder) throw kitError('limit', `한 번에 ${p.maxPerOrder}개까지 살 수 있어요`, { n: p.maxPerOrder });
  if (total > (opt ? opt.stock : p.stock)) throw kitError('limit', '재고가 부족해요', { n: opt ? opt.stock : p.stock });
  if (cart.length >= 50 && !cur) throw kitError('limit', '장바구니는 50개까지예요', { n: 50 });
  return cur ? cart.map((l) => (l === cur ? { ...l, qty: total } : l)) : [...cart, { productId: p.id, optionId, qty }];
}
export const setQty = (cart: readonly CartLine[], i: number, qty: number) => (qty <= 0 ? cart.filter((_, k) => k !== i) : cart.map((l, k) => (k === i ? { ...l, qty } : l)));

export interface Quote { lines: { line: CartLine; product: Product; unit: number; sum: number; problem?: string }[]; subtotal: number; discount: number; total: number; byStore: Record<string, number>; ok: boolean }
/** 주문서 금액 계산(서버도 같은 계산으로 다시 확인). 상품이 바뀌었으면 problem에 적는다 */
export function quote(cart: readonly CartLine[], catalog: ReadonlyMap<string, Product>, coupon?: { amount: number; minOrder: number; storeId?: string }, isAdult = true): Quote {
  const lines = cart.map((line) => {
    const product = catalog.get(line.productId);
    if (!product) return { line, product: { id: line.productId, name: '(없는 상품)' } as Product, unit: 0, sum: 0, problem: 'gone' };
    const opt = line.optionId ? product.options.find((o) => o.id === line.optionId) : undefined;
    const unit = unitPrice(product, opt);
    const problem = !product.active ? 'ended' : (product.adult && !isAdult) ? 'adult' : line.qty > (opt ? opt.stock : product.stock) ? 'stock' : (line.optionId && !opt) ? 'option' : undefined;
    return { line, product, unit, sum: unit * line.qty, problem };
  });
  const subtotal = lines.reduce((s, l) => s + (l.problem ? 0 : l.sum), 0);
  const byStore: Record<string, number> = {};
  for (const l of lines) if (!l.problem) byStore[l.product.storeId] = (byStore[l.product.storeId] ?? 0) + l.sum;
  const base = coupon?.storeId ? byStore[coupon.storeId] ?? 0 : subtotal;
  const discount = coupon && base >= coupon.minOrder ? Math.min(coupon.amount, base) : 0;
  return { lines, subtotal, discount, total: subtotal - discount, byStore, ok: lines.length > 0 && lines.every((l) => !l.problem) && subtotal > 0 };
}
export type PayMethod = 'store' | 'card' | 'easy';
export function orderRequest(q: Quote, method: PayMethod, pickupAt: number, now: number, idempotencyKey: string) {
  if (!q.ok) throw kitError('invalid', '주문할 수 없는 상품이 있어요');
  if (method !== 'store' && !PAYMENT_ENABLED) throw kitError('invalid', '지금은 매장 결제(픽업)만 할 수 있어요');
  if (pickupAt < now + 30 * 60_000 || pickupAt > now + 7 * 86_400_000) throw kitError('invalid', '픽업은 30분 뒤~7일 안이에요');
  if (!/^[A-Za-z0-9-]{16,64}$/.test(idempotencyKey)) throw kitError('invalid', '주문 번호가 맞지 않아요');
  return { lines: q.lines.map((l) => l.line), expectTotal: q.total, method, pickupAt, idempotencyKey };
}
export type OrderStatus = 'placed' | 'accepted' | 'ready' | 'picked' | 'canceled' | 'noshow';
const FLOW: Record<OrderStatus, OrderStatus[]> = { placed: ['accepted', 'canceled'], accepted: ['ready', 'canceled'], ready: ['picked', 'noshow'], picked: [], canceled: [], noshow: [] };
export const canMove = (from: OrderStatus, to: OrderStatus) => FLOW[from].includes(to);
