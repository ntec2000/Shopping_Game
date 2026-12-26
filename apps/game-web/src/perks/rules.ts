// v11 적립 편의 기능: 서버 Services/Perks.php 와 같은 숫자. 모두 무료·현금화 불가 포인트.
import type { RewardSummary } from '../api/types.ts';
import { tr } from '../ui/dom.ts';
import { shownNum } from '../ui/shown.ts';
export const STEPS: Record<number, number> = { 1: 10, 5: 30, 20: 100 };
export const GAMES: Record<string, [string, string]> = { memory: ['카드 뒤집기', '#/memory'], shoot: ['상품 격파', '#/shoot'], quiz: ['가격 맞히기', '#/quiz'],
  hilo: ['더 비싼 상품', '#/easy/hilo'], cheapest: ['최저가 찾기', '#/easy/cheapest'], whichstore: ['어느 매장 상품?', '#/easy/whichstore'], budget: ['예산 안에 장보기', '#/easy/budget'], flash: ['순간 기억', '#/easy/flash'] };
export const POLL_POINTS = 10, PUZZLE_SIZE = 9, PUZZLE_POINTS = 500;
/** A: 미션 줄의 "약 1분 · 최대 400P". 금액은 서버가 보낸 값만 쓰고, 게임마다 다른 1분 게임이나 값을 못 받은 때는 걸리는 시간만 알린다 */
export const EFFORT: Record<string, [string, string?]> = { attendance: ['10초'], video: ['1분'], quiz: ['1분'], mini: ['1분'],
  roulette: ['10초', '무료'], fortune: ['30초'], game: ['2분', '할인 게임'], live: ['15분마다', '할인 게임'], gift: ['10초', '무료'] };
type Sum = Pick<RewardSummary, 'attendance' | 'video'>;
/** 오늘 출석하면(했으면) 받는 포인트. 7일째에는 완성 보너스를 더한다 */
export const attendToday = (a: Sum['attendance']) => { const day = a.todayClaimed ? Math.max(0, a.streak - 1) % 7 : a.streak % 7; return { base: a.rewards[day] ?? 0, total: (a.rewards[day] ?? 0) + (day === 6 ? a.weekBonus : 0) }; };
export function effort(id: string, sum: Sum | null): string | null {
  const e = EFFORT[id]; if (!e) return null;
  const pay = id === 'attendance' && sum ? `${attendToday(sum.attendance).total.toLocaleString('ko-KR')}P`
    : id === 'video' && sum ? tr(`최대 ${Math.max(sum.video.points, sum.video.adPoints ?? 0).toLocaleString('ko-KR')}P`)
    : id === 'quiz' ? tr(`한 문제 ${shownNum('quizBank.pointsPerCorrect', 20)}P`) : id === 'fortune' ? `${shownNum('fun.fortune', 100)}P` : e[1] && tr(e[1]);
  return pay ? tr(`약 ${tr(e[0])} · ${pay}`) : tr(`약 ${tr(e[0])}`);
}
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
