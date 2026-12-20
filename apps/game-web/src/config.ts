/**
 * 개발용 정책 값. 모두 승인 전 값이며 운영 값이 아니다 (docs/approvals.md R1, G2).
 * 실제 서버에서는 app_config 테이블에서 읽는다.
 */
export const DEV_POLICY = {
  version: 'dev-2026-12-11',
  /** 하루 적립 상한 5만P (KST 0시 초기화), 분야별로 고루 나눔. 출석은 상한 밖(별도). v14 사용자 요청 */
  daily: { total: 50_000, caps: {activity: 300, goals: 800, timer: 2000, video: 8000, mini: 4800, quiz: 3000, auction: 4000, gift: 2000, roulette: 4000, fortune: 200, jackpot: 2000, farm: 6000, mission: 600, invite: 3000, stamp: 2000, health: 200, perk: 3000, code: 2000, cashback: 1000, etc: 1000, lounge: 3000} as Record<string, number> },
  /** 출석: 1~7일차 점점 많이, 7일 완성 보너스 (주당 합계 10만P). 하루 상한과 별도 */
  attendanceRewards: [3000, 3000, 4000, 4000, 5000, 5000, 6000],
  attendanceWeekBonus: 70_000,
  /** 라운지 게임 완성 보상 (벽돌 깨기 판 전부 깨기). 하루 횟수 제한 */
  lounge: { breakout: 1000, dailyLimit: 3 },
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
    { id: 'cp-1000', title: '까까바 1,000원 할인권', costPoints: 1_000, faceValueWon: 1000, validDays: 30 }, // 5만P = 1,000원 할인권 50장 (v14 사용자 요청)
    { id: 'item-coupon', title: '게임 아이템 할인권 1장', costPoints: 2000, faceValueWon: 0, validDays: 30 },
  ],
} as const;

/** Asia/Seoul 기준 날짜 키 (YYYY-MM-DD). */
export function kstDay(ms: number): string {
  return new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
}

/** 보상·가격이 아직 예시(가상)값이라는 꼬리표를 보일지. 실제 정책 값으로 운영할 때 false로 바꾼다. */
export const SHOW_EXAMPLE_TAGS = true;
