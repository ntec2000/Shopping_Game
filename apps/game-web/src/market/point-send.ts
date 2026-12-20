/** 까까바 앱으로 포인트 보내기의 규칙. 서버도 같은 값으로 다시 확인한다 (docs/API-POINT-SEND.md) */
export type SendStatus = 'pending' | 'done' | 'returned';
export interface PointSend { id: string; points: number; at: string; status: SendStatus }
export interface PointApp { linked: boolean; points: number; dayLeft: number; items: PointSend[] }
export const SEND = { min: 100, step: 100 } as const;
export const sendWrong = (n: number, x: Pick<PointApp, 'points' | 'dayLeft'>) => !Number.isSafeInteger(n) || n < SEND.min || n % SEND.step ? '100P부터 100P씩 보낼 수 있어요.' : n > x.points ? '가진 포인트보다 많아요.' : n > x.dayLeft ? '오늘 보낼 수 있는 포인트보다 많아요.' : '';
