/**
 * 개발용 정책 값. 모두 승인 전 값이며 운영 값이 아니다 (docs/approvals.md R1, G2).
 * 실제 서버에서는 app_config 테이블에서 읽는다.
 */
export const DEV_POLICY = {
  version: 'dev-2026-12-11',
  /** 하루 적립 상한 (KST 0시 초기화). 모은 포인트는 남고 상한만 매일 새로 시작 */
  daily: { total: 10_000, caps: { attendance: 300, timer: 1000, video: 4000, mini: 2400, quiz: 1500, auction: 2000, gift: 1000, roulette: 2000, fortune: 100, jackpot: 1000, farm: 3000, mission: 300, invite: 1500, stamp: 1000, health: 100, perk: 1500, code: 1000, cashback: 500, etc: 500 } as Record<string, number> },
  attendanceRewards: [300, 300, 300, 300, 300, 300, 300],
  attendanceWeekBonus: 10_000,
  timer: { intervalSec: 1200, reward: 100, dailyLimit: 10 },
  video: { completePermille: 900, points: 400, adPoints: 600, dailyLimit: 10, toleranceMs: 1500 },
  reserveReward: 100,
  game: {
    cooldownSec: 15, timeCutCooldownSec: 5, extendPermille: 2,
    itemCost: { timeCut: 1, extend: 1, auto: 1, cap: 1, shield: 1 },
    capPermille: 50, minBidPermille: 300,
    purchaseRatePermille: 100,
    winReward: 1500, dailyWinRewardLimit: 3,
    startCoupons: 5,
  },
  mini: {
    dailyRewardLimit: 3,
    memory: { pairs: { 6: 200, 8: 300, 10: 400 } as Record<number, number>, minMsPerPair: 1500, timeLimitMs: 180_000 },
    quiz: { questions: 5, passScore: 4, reward: 300, dailyRewardLimit: 3, timeLimitMs: 120_000 },
    easy: { kinds: ['hilo', 'cheapest', 'whichstore', 'budget', 'flash'] as const, questions: 5, passScore: 4, reward: 200, dailyRewardLimit: 3, timeLimitMs: 120_000 },
    shoot: { durationMs: 30_000, targets: 40, lifeMs: 4200, minHitGapMs: 90, tiers: [[30, 400], [20, 300], [10, 200]] as [number, number][], comboGapMs: 700, comboPoints: { 2: 10, 3: 20, 4: 40, 5: 60 } as Record<number, number>, comboMax: 300 },
  },
  game2: { dailyAuctions: 6 },
  fun: { roulette: [[50, 28], [100, 30], [200, 20], [300, 12], [500, 7], [1000, 3]], gift: [[10, 18], [30, 20], [50, 18], [100, 16], [200, 12], [300, 8], [500, 6], [1000, 2]], fortune: 100, jackpot: { dailySpins: 5, three: 300, two: 30, none: 5 } },
  quizBank: { questions: 10, pointsPerCorrect: 20, dailyRuns: 10 },
  live: { periodMin: 15, preMin: 5, durationSec: 600, tickSec: 5, floorPermille: 300, joinPoints: 100, winPoints: 1500, aiMin: 10, aiMax: 1000, aiWinFromPermille: 330, aiWinToPermille: 920 },
  stores: { maxPerUser: 3, maxItems: 12, minItemsForGames: 4 },
  exchange: [
    { id: 'cp-1000', title: '까까바 1,000원 할인권', costPoints: 10_000, faceValueWon: 1000, validDays: 30 },
    { id: 'item-coupon', title: '게임 아이템 할인권 1장', costPoints: 2000, faceValueWon: 0, validDays: 30 },
  ],
} as const;

/** Asia/Seoul 기준 날짜 키 (YYYY-MM-DD). */
export function kstDay(ms: number): string {
  return new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
}

/** 보상·가격이 아직 예시(가상)값이라는 꼬리표를 보일지. 실제 정책 값으로 운영할 때 false로 바꾼다. */
export const SHOW_EXAMPLE_TAGS = true;
