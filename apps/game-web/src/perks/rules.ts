// v11 적립 편의 기능: 서버 Services/Perks.php 와 같은 숫자. 모두 무료·현금화 불가 포인트.
export const STEPS: Record<number, number> = { 1: 10, 5: 30, 20: 100 };
export const GAMES: Record<string, [string, string]> = { memory: ['카드 뒤집기', '#/memory'], shoot: ['상품 격파', '#/shoot'], quiz: ['가격 맞히기', '#/quiz'],
  hilo: ['더 비싼 상품', '#/easy/hilo'], cheapest: ['최저가 찾기', '#/easy/cheapest'], whichstore: ['어느 매장 상품?', '#/easy/whichstore'], budget: ['예산 안에 장보기', '#/easy/budget'], flash: ['순간 기억', '#/easy/flash'] };
export const POLL_POINTS = 10, PUZZLE_SIZE = 9, PUZZLE_POINTS = 500;
/** A: 미션·게임 카드의 "약 1분 · 10P" 배지 (시작 전에 시간과 보상 공개) */
export const EFFORT: Record<string, [string, string]> = { attendance: ['10초', '최대 210P'], video: ['1분', '20P'], quiz: ['1분', '10P'], mini: ['1분', '5P'],
  roulette: ['10초', '무료'], fortune: ['30초', '10P'], game: ['2분', '할인 게임'], live: ['15분마다', '할인 게임'], gift: ['10초', '무료'] };
/** I: 오늘 남은 적립 항목 → 화면 */
export const CAT_LINK: Record<string, [string, string]> = { attendance: ['출석', '#/'], video: ['영상', '#/videos'], quiz: ['퀴즈', '#/trivia'], mini: ['1분 게임', '#/play'],
  roulette: ['룰렛', '#/roulette'], farm: ['텃밭', '#/farm'], mission: ['오늘의 미션', '#/missions'], perk: ['단계 보상·질문', '#/perks'], health: ['건강', '#/health'], stamp: ['스탬프', '#/stamps'] };

export interface Step { at: number; points: number; reached: boolean; claimed: boolean }
export interface StepsView { games: { game: string; name: string; plays: number; steps: Step[] }[] }
export interface Poll { id: number; question: string; options: string[]; points: number; endsOn: string; voted: number | null; result: number[] | null }
export interface PuzzleView { pieces: number; size: number; completed: number; points: number; today: boolean; attendedToday: boolean }
export interface Overview {
  balance: number; today: { earned: number; cap: number; byCategory: Record<string, { earned: number; cap: number }> };
  vouchers: number; vouchersNow: number; voucherRate: number; appName: string | null; coupons: number; stamps: number; expiring: { title: string; storeName: string | null; validUntil: string }[]; pointsExpire: boolean;
  inquiries: { id: number; about: string; status: 'OPEN' | 'DONE'; answer: string | null; at: string }[];
}
export type Period = 'day' | 'week' | 'month';

/** 오늘 남은 적립 (분류별 상한 - 받은 양), 큰 순서 */
export function remaining(o: Overview['today']): { cat: string; left: number }[] {
  return Object.entries(o.byCategory).filter(([k]) => k in CAT_LINK).map(([cat, v]) => ({ cat, left: Math.max(0, v.cap - v.earned) }))
    .filter((x) => x.left > 0).sort((a, b) => b.left - a.left);
}
/** 퀵폴 결과 비율(정수 %) */
export function percents(counts: number[]): number[] {
  const t = counts.reduce((a, b) => a + b, 0) || 1;
  return counts.map((n) => Math.round((100 * n) / t));
}
