/** 까까바 앱으로 포인트 보내기(할인권으로 바뀜)의 규칙. 서버도 같은 값으로 다시 확인한다 (docs/까까바_포인트_연동.md) */
export type SendStatus = 'pending' | 'done' | 'returned';
export interface PointSend { id: string; points: number; vouchers: number; faceValueWon: number; at: number; expiresAt: number; code: string | null; status: SendStatus; cancelling: boolean }
export interface PointApp { linked: boolean; confirmed: boolean; nameHint: string | null; points: number; exchangeable: number; rate: number; faceValueWon: number; dayLeft: number; items: PointSend[] }
/** 한 번에 보낼 수 있는 최대 장수(바꿀 수 있는 포인트·오늘 한도·100장 중 작은 것) */
export const maxVouchers = (x: Pick<PointApp, 'exchangeable' | 'dayLeft' | 'rate'>) => Math.max(0, Math.min(100, Math.floor(Math.min(x.exchangeable, x.dayLeft) / x.rate)));
export const sendWrong = (n: number, x: Pick<PointApp, 'exchangeable' | 'dayLeft' | 'rate'>) => !Number.isSafeInteger(n) || n < 1 || n > 100 ? '할인권은 1~100장으로 골라 주세요.'
  : n * x.rate > x.exchangeable ? '바꿀 수 있는 포인트보다 많아요.' : n * x.rate > x.dayLeft ? '오늘 바꿀 수 있는 한도보다 많아요.' : '';
