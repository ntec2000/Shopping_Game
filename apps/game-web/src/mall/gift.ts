/** 가게 상품 선물: 셈과 단계 이름. 서버 약속은 docs/API-MALL.md, 값과 단계는 서버(MallGifts.php)가 다시 정한다 */
import { GOODS, stockOf, type Product, type Shop } from './product.ts';

export interface MallGift { id: string; state: string; shopId: string; shopName: string; itemId: string; name: string; photo: string; qty: number; card: string; at: number; until: number; to?: string; total?: number; ship?: number; shopTalk?: string; from?: string; orderId?: string | null }
export interface GiftBox { got: MallGift[]; sent: MallGift[]; left: number; off: boolean }
export const NOT_GIFT: readonly string[] = ['서비스·이용권'];
export const canGift = (p: Pick<Product, 'category' | 'gift'>, s: Pick<Shop, 'shipping'> | undefined, goodsOn: boolean) => p.gift === true && !!s?.shipping && !NOT_GIFT.includes(p.category) && (p.category !== GOODS || goodsOn);
/** 보내는 사람이 가게에 낼 돈. 제주·도서 추가 배송비는 붙지 않는다 */
export const giftTotal = (goods: number, s: Pick<Shop, 'shipping'>) => goods + (!s.shipping || (s.shipping.freeFrom > 0 && goods >= s.shipping.freeFrom) ? 0 : s.shipping.base);
export const GIFT_STEP: Record<string, string> = { waiting: '받기 기다림', accepted: '받았어요', packing: '가게가 준비 중', shipped: '배송 중', arrived: '도착했어요', returned: '반품 끝', stopped: '주문이 취소됐어요', canceled: '보내기 취소', declined: '거절', expired: '기간이 지났어요' };
export const PRICES = [['', '모든 값'], ['0-10000', '1만원까지'], ['10000-30000', '1만~3만원'], ['30000-50000', '3만~5만원'], ['50000-0', '5만원부터']] as const;
export const inPrice = (won: number, range: string) => { const [a = 0, b = 0] = range.split('-').map(Number); return won >= a && (!b || won <= b); };
export const giftable = (list: readonly Product[], shops: ReadonlyMap<string, Shop>, goodsOn: boolean) => list.filter((p) => canGift(p, shops.get(p.shopId), goodsOn) && stockOf(p) > 0);
