/** 쇼핑몰 서버와 주고받는 것. 서버 약속은 docs/API-MALL.md */
import { api } from '../api/index.ts';
import type { Shipping } from './ship.ts';
import type { CartLine, Product, Shop, Tree } from './product.ts';

export interface Front { now: number; shops: Shop[]; products: Product[]; coupons: string[] }
export interface Review { id: string; name: string; stars: number; text: string; option: string; at: number; photos?: string[] }
export interface Ask { id: string; productId: string; name: string; text: string; secret: boolean; mine: boolean; at: number; answer: string }
export interface Detail { product: Product; shop: Shop; reviews: Review[]; asks: Ask[]; canReview: boolean }
export interface MallOrder { id: string; shopId: string; storeName: string; lines: { itemId: string; name: string; unit: number; qty: number; sum: number }[]; total: number; off: number; pickupAt: string | null; pickupCode: string | null; status: string; createdAt: string; memo: string; shipping?: Shipping | null; /** 상대의 톡 번호. 배송 주문에만 온다 */ talk?: string }
export interface Mine { shop: Shop | null; products: Product[]; orders: MallOrder[]; asks: Ask[]; /** 서버가 할 수 있는 것. 옛 서버에는 없다 */ can?: string[] }
const get = <T>(path: string) => api.raw<T>('GET', `/v1/mall${path}`), post = <T>(path: string, body: unknown = {}) => api.raw<T>('POST', `/v1/mall${path}`, body);
export const mall = {
  front: () => get<Front>(''), item: (id: string) => get<Detail>(`/items/${encodeURIComponent(id)}`), mine: () => get<Mine>('/mine'),
  saveShop: (s: Shop) => post<Shop>('/shop', s), saveItem: (p: Product) => post<Product>('/items', p), removeItem: (id: string) => post(`/items/${id}/remove`), photo: (image: string) => post<{ src: string }>('/photos', { image }),
  claim: (id: string) => post(`/coupons/${id}/claim`), ask: (id: string, text: string, secret: boolean) => post(`/items/${id}/ask`, { text, secret }), answer: (id: string, text: string) => post(`/asks/${id}/answer`, { text }), review: (id: string, stars: number, text: string, photos: string[]) => post(`/items/${id}/review`, { stars, text, ...(photos.length ? { photos } : {}) }), categories: () => get<{ tree: Tree }>('/categories'),
  order: (o: { shopId: string; lines: CartLine[]; couponId: string; expectTotal: number; pickupAt?: string; shipping?: { zip: string }; memo: string }) => post<MallOrder>('/orders', o), move: (id: string, action: string, body: object = {}) => post<MallOrder>(`/orders/${id}/${action}`, body),
};
const CART = 'kkb-mall-cart', SEEN = 'kkb-mall-seen', LIKE = 'kkb-mall-like';
const read = <T>(k: string): T[] => { try { const v: unknown = JSON.parse(localStorage.getItem(k) ?? '[]'); return Array.isArray(v) ? v as T[] : []; } catch { return []; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 이번만 */ } };
export const readCart = () => read<CartLine>(CART).filter((l) => l && typeof l.id === 'string' && typeof l.key === 'string' && Number.isInteger(l.qty) && l.qty > 0 && l.qty < 100);
export const saveCart = (c: readonly CartLine[]) => write(CART, c);
export const seen = () => read<string>(SEEN), sawItem = (id: string) => write(SEEN, [id, ...seen().filter((x) => x !== id)].slice(0, 20));
export const liked = () => read<string>(LIKE), toggleLike = (id: string) => { const l = liked(), on = !l.includes(id); write(LIKE, on ? [id, ...l].slice(0, 200) : l.filter((x) => x !== id)); return on; };
