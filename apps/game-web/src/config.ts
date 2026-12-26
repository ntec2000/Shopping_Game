/**
 * 개발용 정책 값. 모두 승인 전 값이며 운영 값이 아니다 (docs/approvals.md R1, G2).
 * 실제 서버에서는 app_config 테이블에서 읽는다.
 */
export const DEV_POLICY = {
  version: 'dev-2026-12-11',
  /** 하루 적립 상한 5만P (KST 0시 초기화), 분야별로 고루 나눔. 출석은 상한 밖(별도). v14 사용자 요청 */
  daily: { total: 50_000, caps: {activity: 300, goals: 600, timer: 100, video: 600, mini: 500, quiz: 300, auction: 500, gift: 100, roulette: 100, fortune: 50, jackpot: 100, farm: 500, mission: 100, invite: 3000, stamp: 2000, health: 50, perk: 1000, code: 2000, cashback: 1000, etc: 1000, lounge: 100} as Record<string, number> },
  /** 활동 하나의 값 (서버 Config actPoints와 같음) */
  actPoints: { talk: 3, post: 10, comment: 3, answer: 5, market: 10, work: 5, news: 2, ai: 2, card: 2, money: 3, pet: 3, friend: 10, game: 5 } as Record<string, number>,
  /** 출석: 1~7일차 점점 많이, 7일 완성 보너스 (주당 합계 1,000P). 하루 상한과 별도 */
  attendanceRewards: [50, 60, 70, 80, 90, 100, 150],
  attendanceWeekBonus: 400,
  /** 라운지 게임 완성 보상 (벽돌 깨기 판 전부 깨기). 하루 횟수 제한 */
  lounge: { breakout: 30, dailyLimit: 3 },
  timer: { intervalSec: 1200, reward: 10, dailyLimit: 5 },
  video: { completePermille: 900, points: 20, adPoints: 30, dailyLimit: 10, toleranceMs: 1500 },
  reserveReward: 10,
  game: {
    cooldownSec: 15, timeCutCooldownSec: 5, extendPermille: 2,
    itemCost: { timeCut: 1, extend: 1, auto: 1, cap: 1, shield: 1 },
    capPermille: 50, minBidPermille: 300,
    purchaseRatePermille: 100,
    winReward: 50, dailyWinRewardLimit: 3,
    startCoupons: 5,
  },
  mini: {
    dailyRewardLimit: 3,
    memory: { pairs: { 6: 10, 8: 15, 10: 20 } as Record<number, number>, minMsPerPair: 1500, timeLimitMs: 180_000 },
    quiz: { questions: 5, passScore: 4, reward: 20, dailyRewardLimit: 3, timeLimitMs: 120_000 },
    easy: { kinds: ['hilo', 'cheapest', 'whichstore', 'budget', 'flash'] as const, questions: 5, passScore: 4, reward: 15, dailyRewardLimit: 3, timeLimitMs: 120_000 },
    shoot: { durationMs: 30_000, targets: 40, lifeMs: 4200, minHitGapMs: 90, tiers: [[30, 30], [20, 20], [10, 10]] as [number, number][], comboGapMs: 700, comboPoints: { 2: 1, 3: 2, 4: 3, 5: 5 } as Record<number, number>, comboMax: 20 },
  },
  game2: { dailyAuctions: 6 },
  fun: { rouletteSlots: 6, roulette: 20, gift: 10, fortune: 10, dailySpins: 5, spin: 5 },
  quizBank: { questions: 10, pointsPerCorrect: 2, dailyRuns: 10 },
  live: { periodMin: 15, preMin: 5, durationSec: 600, tickSec: 5, floorPermille: 300, joinPoints: 5, winPoints: 100, aiMin: 10, aiMax: 1000, aiWinFromPermille: 330, aiWinToPermille: 920 },
  stores: { maxPerUser: 3, maxItems: 12, minItemsForGames: 4 },
  exchange: [
    { id: 'item-coupon', title: '게임 아이템 할인권 1장', costPoints: 2000, faceValueWon: 0, validDays: 30 },
  ],
} as const;

/** Asia/Seoul 기준 날짜 키 (YYYY-MM-DD). */
export function kstDay(ms: number): string {
  return new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
}

/** 보상·가격이 아직 예시(가상)값이라는 꼬리표를 보일지. 실제 정책 값으로 운영할 때 false로 바꾼다. */
export const SHOW_EXAMPLE_TAGS = true;
