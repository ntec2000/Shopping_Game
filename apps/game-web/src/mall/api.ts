/** 쇼핑몰 서버와 주고받는 것. 서버 약속은 docs/API-MALL.md */
import { api } from '../api/index.ts';
import type { Shipping } from './ship.ts';
import { withCoupons, type Benefits, type CartLine, type Product, type Shop, type Tree } from './product.ts';
import type { Sale } from './table.ts';

export interface Front { now: number; shops: Shop[]; products: Product[]; coupons: string[] }
export interface Review { id: string; name: string; stars: number; text: string; option: string; at: number; /** 꾸민 글(스위치 mallrich) */ rich?: unknown; photos?: string[]; /** 내가 쓴 후기 */ mine?: boolean }
export interface Ask { id: string; productId: string; name: string; text: string; secret: boolean; mine: boolean; at: number; answer: string; /** 꾸민 글(스위치 mallrich) */ rich?: unknown; answerRich?: unknown }
/** 글 칸 하나에서 보내는 값 */
export interface Said { text: string; rich?: unknown }
export interface Detail { product: Product; shop: Shop; reviews: Review[]; asks: Ask[]; canReview: boolean }
export interface MallOrder { /** 테이블 QR 주문이면 테이블 번호 */ table?: number | null; /** 받을 매장(장소별 재고) */ place?: string | null; id: string; shopId: string; storeName: string; lines: { itemId: string; /** 고른 옵션. 옛 서버에는 없다 */ key?: string; name: string; unit: number; qty: number; sum: number }[]; total: number; off: number; pickupAt: string | null; pickupCode: string | null; status: string; createdAt: string; memo: string; shipping?: Shipping | null; /** 상대의 톡 번호. 배송 주문에만 온다 */ talk?: string; /** 선물로 받은 주문. 받는 사람에게는 값이 0으로 온다 */ gift?: boolean; /** 선물 값을 낼 사람(가게에만 온다) */ payer?: string }
export interface Mine { shop: Shop | null; products: Product[]; orders: MallOrder[]; asks: Ask[]; /** 서버가 할 수 있는 것. 옛 서버에는 없다 */ can?: string[] }
export interface Showcase { banners: { title: string; image: string; itemId: string }[]; events: { title: string; itemIds: string[] }[] }
export interface Alerts { orders: string[]; stock: { itemId: string; key: string; stock: number }[] }
export type BulkRow = { row: number; ok: boolean; id?: string; code?: string };
const get = <T>(path: string) => api.raw<T>('GET', `/v1/mall${path}`), post = <T>(path: string, body: unknown = {}) => api.raw<T>('POST', `/v1/mall${path}`, body);
export const mall = {
  front: async () => { const f = await get<Front>(''); return { ...f, shops: f.shops.map(withCoupons) }; }, item: (id: string) => get<Detail>(`/items/${encodeURIComponent(id)}`).then((d) => ({ ...d, shop: withCoupons(d.shop) })), mine: () => get<Mine>('/mine').then((m) => ({ ...m, shop: withCoupons(m.shop) })),
  saveShop: (s: Shop) => post<Shop>('/shop', s), saveItem: (p: Product) => post<Product>('/items', p), removeItem: (id: string) => post(`/items/${id}/remove`), photo: (image: string) => post<{ src: string }>('/photos', { image }),
  claim: (id: string) => post(`/coupons/${id}/claim`), ask: (id: string, said: Said, secret: boolean) => post(`/items/${id}/ask`, { ...said, secret }), answer: (id: string, said: Said) => post(`/asks/${id}/answer`, said), review: (id: string, stars: number, said: Said, photos: string[]) => post(`/items/${id}/review`, { stars, ...said, ...(photos.length ? { photos } : {}) }), categories: () => get<{ tree: Tree }>('/categories'),
  order: (o: { shopId: string; lines: CartLine[]; couponId: string; expectTotal: number; pickupAt?: string; shipping?: { zip: string }; table?: string; tableKey?: string; place?: string; memo: string }) => post<MallOrder>('/orders', o), move: (id: string, action: string, body: object = {}) => post<MallOrder>(`/orders/${id}/${action}`, body),
  /* 상품 설명 판: 임시 저장과 지난 판 되돌리기. 옛 서버에서는 실패하고 화면이 단추를 숨긴다 */
  pages: (id: string) => get<{ versions: { id: string; created_at: string }[]; draft: unknown[] | null }>(`/items/${encodeURIComponent(id)}/pages`),
  saveDraft: (id: string, draft: unknown[]) => post<{ draft: unknown[] }>(`/items/${encodeURIComponent(id)}/pages`, { draft }), restorePage: (id: string, restore: string) => post<{ page: unknown[] }>(`/items/${encodeURIComponent(id)}/pages`, { restore }),
  /* 아래는 0039·0040 서버부터. 없으면 화면이 숨는다 */
  showcase: (admin = false) => get<Showcase>(`${admin ? '/review' : ''}/showcase`), saveShowcase: (s: Showcase) => post<Showcase>('/review/showcase', s), benefits: (shopId: string) => get<Benefits>(`/benefits?shopId=${encodeURIComponent(shopId)}`),
  bulk: (type: 'items' | 'shipments', rows: object[]) => post<{ rows: BulkRow[] }>(`/bulk/${type}`, { rows }), sales: (from: string, to: string) => get<{ rows: Sale[] }>(`/sales?from=${from}&to=${to}`), alerts: () => get<Alerts>('/alerts?threshold=5'),
  partialTotal: (id: string, itemId: string, key: string, qty: number) => get<{ total: number }>(`/orders/${id}/partial?itemId=${encodeURIComponent(itemId)}&key=${encodeURIComponent(key)}&qty=${qty}`), partial: (id: string, l: { itemId: string; key: string; qty: number; expectTotal: number }) => post<MallOrder>(`/orders/${id}/partial`, l),
};
const FOUND = 'kkb-mall-found', CART = 'kkb-mall-cart', SEEN = 'kkb-mall-seen', LIKE = 'kkb-mall-like';
const read = <T>(k: string): T[] => { try { const v: unknown = JSON.parse(localStorage.getItem(k) ?? '[]'); return Array.isArray(v) ? v as T[] : []; } catch { return []; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 이번만 */ } };
export const readCart = () => read<CartLine>(CART).filter((l) => l && typeof l.id === 'string' && typeof l.key === 'string' && Number.isInteger(l.qty) && l.qty > 0 && l.qty < 100);
export const saveCart = (c: readonly CartLine[]) => write(CART, c);
export const seen = () => read<string>(SEEN), sawItem = (id: string) => write(SEEN, [id, ...seen().filter((x) => x !== id)].slice(0, 20));
/** 최근 찾은 말. 이 기기에만 둔다 */
export const found = () => read<string>(FOUND).filter((x) => typeof x === 'string'), addFound = (v: string) => { const x = v.trim().slice(0, 40); if ([...x].length > 1) write(FOUND, [x, ...found().filter((y) => y !== x)].slice(0, 10)); }, clearFound = () => write(FOUND, []);
export const liked = () => read<string>(LIKE), toggleLike = (id: string) => { const l = liked(), on = !l.includes(id); write(LIKE, on ? [id, ...l].slice(0, 200) : l.filter((x) => x !== id)); return on; };
