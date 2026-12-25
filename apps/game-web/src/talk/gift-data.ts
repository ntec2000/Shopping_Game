import { shown, shownNum } from '../ui/shown.ts';
/** 대화방 선물의 규칙. 금액, 한도, 받은 상태는 서버가 정하고 대화방 카드는 번호만 믿는다 (docs/API-GIFT.md) */
export const GIFT = 'com.kkakkabatalk.gift';
export const GIFT_RULE = { step: 100, get min() { return shown('rules.giftMin', 100); }, get max() { return shown('rules.giftMax', 1000); }, get day() { return shown('rules.giftDay', 3000); }, get month() { return shown('rules.giftMonth', 10_000); } };
export type GiftKind = 'points' | 'coupon' | 'envelope';
export interface GiftRef { id: string; kind: GiftKind; to: string; memo: string }
export type GiftStatus = 'waiting' | 'accepted' | 'declined' | 'canceled' | 'expired';
export interface Gift { id: string; kind: 'points' | 'coupon'; title: string; amount: number; memo: string; status: GiftStatus; sent: boolean; who: string; at: number; until: number }
/** 서버 Envelopes.php의 view와 같은 모양 */
export interface Envelope { id: string; total: number; count: number; each: number; memo: string; until: number; opened: number; left: number; expired: boolean; mine: boolean; sender: boolean; received: number; refund: number }
export const STATUS: Record<GiftStatus, string> = { waiting: '받기를 기다려요', accepted: '받았어요', declined: '거절했어요', canceled: '보낸 사람이 취소했어요', expired: '기간이 지나 돌려줬어요' };

const ID = /^[a-f0-9]{32}$/, KINDS: readonly string[] = ['points', 'coupon', 'envelope'];
const memoOf = (v: unknown) => typeof v === 'string' ? [...v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').trim()].slice(0, 30).join('') : '';
export function readGift(v: unknown): GiftRef | null {
  const g = v as Partial<Record<keyof GiftRef, unknown>> | null; if (!g || typeof g !== 'object' || typeof g.id !== 'string' || !ID.test(g.id) || !KINDS.includes(g.kind as string)) return null;
  return { id: g.id, kind: g.kind as GiftKind, to: typeof g.to === 'string' ? g.to.slice(0, 255) : '', memo: memoOf(g.memo) };
}
/** 보낼 수 없는 값이면 이유, 보낼 수 있으면 빈 글 */
export const pointsWrong = (n: number, balance: number) => !Number.isInteger(n) || n < GIFT_RULE.min || n > GIFT_RULE.max || n % GIFT_RULE.step ? `한 번에 ${shownNum('rules.giftMin', 100)}P부터 ${shownNum('rules.giftMax', 1000)}P까지, 100P씩 보낼 수 있어요.` : n > balance ? '가진 포인트보다 많아요.' : '';
/** 봉투: 2~20명, 한 사람에게 10P 이상. 똑같이 나누고 나머지는 빼지 않는다 */
export const shareOf = (total: number, count: number) => Number.isInteger(count) && count >= 2 && count <= 20 && Math.floor(total / count) >= 10 ? Math.floor(total / count) : 0;
