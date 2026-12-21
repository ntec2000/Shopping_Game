/** 결제의 규칙과 모양 (약속: docs/코덱스_클로드_작업분담.md의 '결제 흐름'). 금액은 서버가 정하고 앱은 보여 주기만 한다 */
export const PAY_KIND = { membership: '월정액', deposit: '예약금', ticket: '예약·티켓', adcharge: '광고비 충전', mall: '쇼핑몰 주문' } as const;
export type PayKind = keyof typeof PAY_KIND;
export const PAY_STATE = { ready: '결제 전', checking: '확인하고 있어요', paid: '결제했어요', part: '일부 돌려받았어요', refunded: '모두 돌려받았어요', canceled: '취소했어요', failed: '결제하지 못했어요', expired: '시간이 지났어요' } as const;
export type PayState = keyof typeof PAY_STATE;
export interface PayEvent { at: number; what: string; amount: number }
export interface PayOrder { id: string; kind: PayKind; title: string; amount: number; refunded: number; state: PayState; at: number; paidAt: number | null; expiresAt: number; canCancel: boolean; events: PayEvent[]; /** 결제창에 넘길 공개 값 */ client?: PayClient }
export interface PayClient { provider: string; [k: string]: unknown }
export interface PayInfo { on: boolean; provider: string; membership: { price: number; points: number; active: boolean; until: number | null; payPermille: { normal: number; member: number } }; charged: number }

/**
 * 결제 회사 자리. 계약하면 여기에 한 줄을 더한다: 결제창을 열고 서버가 승인에 쓸 값을 돌려준다. 그만두면 빈칸.
 * 다른 화면으로 갔다가 돌아오는 방식이면 돌아올 주소를 `#/pay?o=주문번호&t=승인값`으로 한다.
 */
export type Gate = (order: PayOrder) => Promise<string>;
export const GATES: Record<string, Gate> = {
  // 이 컴퓨터에서만 쓰는 시험용. 서버도 localhost가 아니면 받지 않는다
  test: async () => ['localhost', '127.0.0.1'].includes(location.hostname) && confirm('시험용 결제예요. 결제한 것으로 할까요?') ? 'test-ok' : '',
};
export const canPay = (i: PayInfo) => i.on && Object.hasOwn(GATES, i.provider);
/** 낙찰했을 때 정가의 몇 퍼센트를 깎아 주는지 */
export const offRate = (permille: number) => (1000 - permille) / 10;
/** 돌려줄 수 있는 돈 */
export const leftOf = (o: Pick<PayOrder, 'amount' | 'refunded' | 'state'>) => o.state === 'paid' || o.state === 'part' ? Math.max(0, o.amount - o.refunded) : 0;
/** 관리자가 적은 환불 금액. 틀리면 null */
export const refundOf = (text: string, o: PayOrder) => { const n = Number(text.replaceAll(',', '').trim() || NaN); return Number.isInteger(n) && n > 0 && n <= leftOf(o) ? n : null; };
export const settled = (s: PayState) => s !== 'ready' && s !== 'checking';
