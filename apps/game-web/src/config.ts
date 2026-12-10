/**
 * 개발용 정책 값. 모두 승인 전 값이며 운영 값이 아니다 (docs/approvals.md R1, G2).
 * 실제 서버에서는 app_config 테이블에서 읽는다.
 */
export const DEV_POLICY = {
  version: 'dev-2026-12-10',
  attendanceRewards: [100, 100, 200, 200, 300, 300, 1000],
  timer: { intervalSec: 1200, reward: 20, dailyLimit: 10 },
  video: { unitMs: 60_000, pointsPerUnit: 10, dailyLimitUnits: 30, toleranceMs: 1500 },
  videoMilestones: [
    { minutes: 10, points: 100 },
    { minutes: 20, points: 200 },
    { minutes: 30, points: 300 },
  ],
  reserveReward: 20,
  inviteReward: 500,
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
    quiz: { questions: 5, passScore: 4, reward: 10, dailyRewardLimit: 1, timeLimitMs: 120_000 },
    easy: { kinds: ['hilo', 'cheapest', 'whichstore', 'budget', 'flash'] as const, questions: 5, passScore: 4, reward: 5, dailyRewardLimit: 1, timeLimitMs: 120_000 },
    shoot: { durationMs: 30_000, targets: 40, lifeMs: 4200, minHitGapMs: 90, tiers: [[30, 15], [20, 10], [10, 5]] as [number, number][] },
  },
  game2: { dailyAuctions: 6 },
  stores: { maxPerUser: 3, maxItems: 12, minItemsForGames: 4 },
  exchange: [
    { id: 'cp-1000', title: '까까바 1,000원 할인권', costPoints: 1000, faceValueWon: 1000, validDays: 30 },
    { id: 'cp-3000', title: '까까바 3,000원 할인권', costPoints: 3000, faceValueWon: 3000, validDays: 30 },
    { id: 'item-coupon', title: '게임 아이템 할인권 1장', costPoints: 300, faceValueWon: 0, validDays: 30 },
  ],
} as const;

/** Asia/Seoul 기준 날짜 키 (YYYY-MM-DD). */
export function kstDay(ms: number): string {
  return new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);
}
