/**
 * 까까바 리워드·게임 API 계약 (docs/openapi.yaml과 같은 형태).
 * 금액(원)은 bigint 정밀도를 지키려고 JSON에서 문자열로 주고받는다. 포인트는 안전 정수 범위의 number.
 */
export type RoundStatus = 'ACTIVE' | 'WON' | 'BUSTED';
export type ItemKind = 'timeCut' | 'extend' | 'auto' | 'cap' | 'shield';
export type CardState = 'start' | 'progress' | 'claimable' | 'done' | 'limit' | 'error';

export interface ApiError { code: string; message: string; status: number; retryAfterMs?: number }

export interface RewardSummary {
  points: number;
  coupons: number; // 까까바 할인권 보유 수 (게임 아이템용)
  payoutEnabled: boolean;
  policyVersion: string;
  attendance: { streak: number; todayClaimed: boolean; rewards: number[]; periodLabel: string };
  timer: { state: 'idle' | 'running' | 'claimable' | 'limit'; nextClaimAt: string | null; claimedToday: number; dailyLimit: number; reward: number; intervalSec: number };
  video: { todayUnits: number; dailyLimitUnits: number; carryMs: number; pointsPerUnit: number; milestones: { minutes: number; points: number }[] };
  reserve: { state: 'none' | 'reserved' | 'claimable'; reward: number };
  invite: { applied: boolean; reward: number };
  game: { todayWins: number; winReward: number; dailyWinRewardLimit: number };
}

export interface LedgerEntry { id: string; at: string; amount: number; reason: string; balanceAfter: number }

export interface ExchangeItem { id: string; title: string; costPoints: number; faceValueWon: number; validDays: number }
export interface ExchangeOrder { id: string; itemId: string; status: 'PENDING' | 'SETTLED' | 'RELEASED' | 'UNKNOWN'; couponCode?: string }

export interface Auction {
  id: string;
  name: string;
  category: string;
  startPrice: string; // P (원, 정수 문자열)
  purchaseRatePermille: number; // 낙찰 시 구매가 비율
  thumb: string; // 이모지 대신 쓰는 짧은 라벨 (그래픽 에셋 없음)
  hue: number;
}

export interface RoundEvent { seq: number; ratePermille: number; decrease: string; after: string; at: string; auto: boolean; shielded?: boolean }

export interface RoundView {
  id: string;
  auctionId: string;
  startPrice: string;
  bidPrice: string;
  currentPrice: string;
  tolerance: string;
  status: RoundStatus;
  requestCount: number;
  nextRequestAt: string;
  cooldownSec: number;
  items: Record<ItemKind, boolean>;
  shieldArmed?: boolean;
  events: RoundEvent[];
  purchasePrice: string | null;
}

export interface GameConfig { cooldownSec: number; timeCutCooldownSec: number; extendPermille: number; itemCost: Record<ItemKind, number>; capPermille: number; minBidPermille: number }

export interface VideoItem { id: string; title: string; store: string; durationMs: number; hue: number; tag: string; src?: string | null }
export interface VideoSession { id: string; videoId: string; token: string; creditedMs: number }
export interface HeartbeatInput { seq: number; state: 'playing' | 'paused' | 'buffering' | 'ended' | 'seek' | 'hidden'; positionMs: number }
export interface HeartbeatResult { credited: number; summary: RewardSummary['video']; points: number; limitReached: boolean }

// ── 가상 매장 미니게임 ──
export interface StoreItem { id: string; name: string; price: number; img?: string | null; emoji?: string }
export interface Store { id: string; name: string; type: string; hue: number; items: StoreItem[] }
export interface StoreCatalog { notice: string; stores: Store[] }
export interface CardItem { id: string; name: string; price: number; img: string | null; emoji?: string; storeName: string; hue: number }
export interface MiniStatus {
  memory: { rewardedToday: number; dailyLimit: number; rewards: Record<string, number> };
  shoot: { rewardedToday: number; dailyLimit: number; tiers: { hits: number; points: number }[] };
  quiz: { rewardedToday: number; dailyLimit: number; reward: number; questions: number; passScore: number };
}
export interface QuizGame { id: string; questions: { item: Omit<CardItem, 'price'>; choices: number[] }[]; passScore: number; timeLimitMs: number; startedAt: string }
export interface QuizAnswer { correct: boolean; answer: number; score: number; done: boolean; reward: number; limitReached: boolean }
export interface MemoryGame { id: string; pairs: number; cards: number; storeId: string | null; timeLimitMs: number; startedAt: string }
export interface FlipResult {
  card: { index: number; item: CardItem }; result: 'first' | 'match' | 'miss'; other: { index: number; item: CardItem } | null;
  matchedPairs: number; flips: number; done: boolean; reward: number; limitReached: boolean; elapsedMs: number;
}
export interface ShootTarget { t: number; itemId: string; spawnMs: number; lane: number; lifeMs: number }
export interface ShootGame { id: string; storeId: string; durationMs: number; targets: ShootTarget[]; startedAt: string }
export interface ShootHit { t: number; at: number }
export interface ShootResult { hits: number; submitted: number; totalWon: number; points: number; reward: number; limitReached: boolean }

export interface Api {
  readonly mode: 'mock' | 'http';
  summary(): Promise<RewardSummary>;
  ledger(): Promise<LedgerEntry[]>;
  claimAttendance(): Promise<RewardSummary>;
  startTimer(): Promise<RewardSummary>;
  claimTimer(): Promise<RewardSummary>;
  reserveTomorrow(): Promise<RewardSummary>;
  claimReserve(): Promise<RewardSummary>;
  applyInvite(code: string): Promise<RewardSummary>;
  exchangeCatalog(): Promise<ExchangeItem[]>;
  exchange(itemId: string): Promise<ExchangeOrder>;

  auctions(): Promise<Auction[]>;
  gameConfig(): Promise<GameConfig>;
  activeRound(): Promise<RoundView | null>;
  getRound(id: string): Promise<RoundView>;
  createRound(auctionId: string, bidPrice: string): Promise<RoundView>;
  discount(roundId: string): Promise<RoundView>;
  boost(roundId: string, item: ItemKind): Promise<RoundView>;

  videoFeed(): Promise<VideoItem[]>;
  startVideo(videoId: string): Promise<VideoSession>;
  heartbeat(sessionId: string, input: HeartbeatInput): Promise<HeartbeatResult>;
  endVideo(sessionId: string, positionMs: number): Promise<HeartbeatResult>;

  stores(): Promise<StoreCatalog>;
  miniStatus(): Promise<MiniStatus>;
  memoryStart(storeId: string | null, pairs: number): Promise<MemoryGame>;
  memoryFlip(gameId: string, index: number): Promise<FlipResult>;
  quizStart(): Promise<QuizGame>;
  quizAnswer(gameId: string, q: number, choice: number): Promise<QuizAnswer>;
  shootStart(storeId: string): Promise<ShootGame>;
  shootFinish(gameId: string, hits: ShootHit[]): Promise<ShootResult>;
}

export class ApiFailure extends Error implements ApiError {
  code: string; status: number; retryAfterMs?: number;
  constructor(e: ApiError) { super(e.message); this.code = e.code; this.status = e.status; this.retryAfterMs = e.retryAfterMs; }
}

/** 변경 요청마다 새 멱등키. 재시도 시에는 같은 키를 재사용해야 한다. */
export const newIdempotencyKey = () => crypto.randomUUID();
