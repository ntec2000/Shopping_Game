/**
 * 까까바톡 게임쇼핑·게임 API 계약 (docs/openapi.yaml과 같은 형태).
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
  attendance: { streak: number; todayClaimed: boolean; rewards: number[]; periodLabel: string; weekBonus: number };
  timer: { state: 'idle' | 'running' | 'claimable' | 'limit'; nextClaimAt: string | null; claimedToday: number; dailyLimit: number; reward: number; intervalSec: number };
  video: { todayVideos: number; dailyLimit: number; points: number; adPoints: number };
  reserve: { state: 'none' | 'reserved' | 'claimable'; reward: number };
  game: { todayWins: number; winReward: number; dailyWinRewardLimit: number };
  /** 오늘 적립 (하루 상한 50,000P) */
  today: { earned: number; cap: number; byCategory: Record<string, { earned: number; cap: number }> };
  linked: boolean; // 까까바 앱 회원과 연결됨
}

/** 포인트 누적 현황 (그래프). GET /v1/rewards/stats?days=7|30|90 */
export interface PointDay { date: string; earned: number; spent: number; balance: number }
export interface PointStats {
  range: { from: string; to: string; days: number }; days: PointDay[]; balance: number;
  periodEarned: number; todayEarned: number; avgEarned: number; best: { date: string; earned: number } | null; lifetimeEarned: number;
  /** 기간 동안 쓴 포인트: 할인권 교환 / 아이템 구매(게임 아이템 할인권) / 그 밖 */
  periodSpent: number; spentBy: { coupon: number; item: number; other: number };
}
export interface LedgerEntry { id: string; at: string; amount: number; reason: string; balanceAfter: number }

export interface ExchangeItem { id: string; title: string; costPoints: number; faceValueWon: number; validDays: number }
export interface ExchangeOrder { id: string; itemId: string; status: 'PENDING' | 'SETTLED' | 'RELEASED' | 'UNKNOWN' | 'HELD' | 'ISSUED'; couponCode?: string | null }
/** HELD: 보관(앱 연결 전), ISSUED: 까까바 회원에게 발급됨 */
export interface Coupon { id: string; title: string; faceValueWon: number; code: string; status: 'HELD' | 'ISSUED'; at: string }
/** 광고·공지. slot top/bottom=배너, popup=카드 더미 공지. href는 '#/...' 또는 https 주소만. */
export interface Ad { id: string; slot: 'top' | 'bottom' | 'popup'; title: string; body?: string; href?: string; cta?: string; tone?: 'purple' | 'mint' | 'ink'; label?: string; /** 내 정보에 맞춘 광고일 때 */ why?: string; /** 한 사람에게 하루에 보일 횟수(없으면 제한 없음) */ perDay?: number; /** 서버가 이 배너의 노출·누름을 셀 때만 참 */ track?: boolean }
/** 실시간 경매 회차 (서버 Live::view 와 같은 모양). ai = AI 참가자 수(실제와 따로 표시) */
export interface LiveRound {
  id: string; opensAt: string; startsAt: string; endsAt: string; status: 'soon' | 'open' | 'live' | 'ended';
  item: { id: string; name: string; category?: string; emoji?: string; img?: string; detail?: string };
  startPrice: number; floorPrice: number; price: number; nextPrice: number; step: number; steps: number; tickMs: number;
  real: number; ai: number; viewers?: number; registered: boolean;
  winner: { kind: 'AI' | 'USER' | 'ME'; label: string; price: number; at: string } | null;
  log: { at: string; kind: 'ai' | 'user' | 'sys' | 'win'; text: string }[];
}
export interface LiveOverview { now: string; current: LiveRound; next: LiveRound; policy: { joinPoints: number; winPoints: number; preMin: number; periodMin: number } }
export interface LiveResult { credited: number; round: LiveRound; points: number }
export interface FunStatus {
  roulette: { done: boolean; prize: number | null; credited: number; segments: number[]; stores?: string[]; slot: number | null };
  gift: { done: boolean; prize: number | null; credited: number };
  fortune: { done: boolean; prize: number | null; credited: number; points: number };
  jackpot?: { spins: number; dailySpins: number; stores: string[]; pays: { three: number; two: number; none: number } };
}
export interface JackpotResult { reels: number[]; match: number; prize: number; credited: number; spins: number; dailySpins: number; points: number; limited: boolean }
export type FunKind = 'roulette' | 'gift' | 'fortune';
export interface FunResult { prize: number; slot: number | null; credited: number; points: number; limited: boolean }
export interface TriviaCategory { id: string; name: string; icon: string; count: number; my: { answered: number; correct: number; best: number } }
export interface TriviaBank { categories: TriviaCategory[]; questionsPerRun: number; pointsPerCorrect: number; todayRuns: number; dailyRuns: number }
export interface TriviaRun { id: string; category: { id: string; name: string; icon: string }; questions: { n: number; q: string; choices: string[]; media?: string }[]; rewarded: boolean; pointsPerCorrect: number }
export interface TriviaAnswer {
  correct: boolean; answer: number; credited: number; answered: number; score: number; done: boolean;
  result: { score: number; total: number; earned: number; category: { answered: number; correct: number; best: number } } | null;
}
/** 채팅(까까바톡) 계정으로 쇼핑 로그인 결과. POST /v1/auth/matrix */
export interface MatrixAuthResult { matrixUserId: string; points: number; mergedPoints: number; isNew: boolean }
export interface LinkCode { linked: boolean; code: string | null; expiresAt: string | null }

export interface Auction {
  id: string;
  name: string;
  category: string;
  startPrice: string; // P (원, 정수 문자열)
  purchaseRatePermille: number; // 낙찰 시 구매가 비율
  thumb: string; // 짧은 라벨
  hue: number;
  emoji?: string; // 상품 일러스트 (예시 상품: 실제 브랜드·사진 아님)
  detail?: string; // 상품 상세
  img?: string; // 자유 라이선스 사진 (public/auctions/, 출처는 credit)
  credit?: string | null; // 사진 출처 '작가 · 라이선스'
  spec?: AuctionSpec; // 상세 정보 (예시 값)
  photos?: string[]; // 사진 여러 장 (관리자가 올린 사진 우선)
  sourceUrl?: string | null; // 사진·정보 제공처 링크
  participants?: number; // 지금까지 이 상품에 입찰한 실제 회원 수
  todayParticipants?: number; // 오늘 입찰한 실제 회원 수
  activeParticipants?: number; // 지금 진행 중인 참여자 수(서버가 줄 때만)
}

/** 리셀·리퍼브 몰의 상세 항목 구성을 참고한 예시 상세 */
export interface AuctionSpec { condition: string; listPrice: number; checks: string[]; box: string[]; warranty?: string }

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

export interface GameConfig { cooldownSec: number; timeCutCooldownSec: number; extendPermille: number; itemCost: Record<ItemKind, number>; capPermille: number; minBidPermille: number; pointCost?: Partial<Record<ItemKind | 'restart', number>> }

export interface VideoItem { id: string; title: string; store: string; durationMs: number; hue: number; tag: string; src?: string | null; ad?: boolean; rewarded?: boolean; href?: string; spot?: string }
export interface VideoSession { id: string; videoId: string; token: string; creditedMs: number }
export interface HeartbeatInput { seq: number; state: 'playing' | 'paused' | 'buffering' | 'ended' | 'seek' | 'hidden'; positionMs: number }
export interface HeartbeatResult { credited: number; summary: RewardSummary['video']; points: number; limitReached: boolean; rewarded?: boolean }

// ── 동네 매장 미니게임 ──
export interface StoreItem { id: string; name: string; price: number; img?: string | null; emoji?: string; credit?: string }
export interface Store { id: string; name: string; type: string; hue: number; items: StoreItem[]; intro?: string | null; registered?: boolean;
  /** 홍보 정보 (동네 매장은 catalog.json, 관리자 매장은 관리자 화면에서 입력) */
  slogan?: string; address?: string; hours?: string; contact?: string; tags?: string[]; promo?: string; promoted?: boolean }
export interface StoreCatalog { notice: string; stores: Store[] }
export interface CardItem { id: string; name: string; price: number; img: string | null; emoji?: string; storeName: string; hue: number }
export interface MiniStatus {
  memory: { rewardedToday: number; dailyLimit: number; rewards: Record<string, number> };
  shoot: { rewardedToday: number; dailyLimit: number; tiers: { hits: number; points: number }[] };
  quiz: { rewardedToday: number; dailyLimit: number; reward: number; questions: number; passScore: number };
  easy: EasyStatus[];
}
export type EasyKind = 'hilo' | 'cheapest' | 'whichstore' | 'budget' | 'flash';
export type QuizKind = 'quiz' | EasyKind;
export interface EasyStatus { kind: EasyKind; name: string; rewardedToday: number; dailyLimit: number; reward: number }
/** 공개용 상품: 정답이 되는 가격·매장은 서버가 빼고 보낸다 */
export type PublicItem = Omit<CardItem, 'price' | 'storeName'> & { price?: number; storeName?: string };
export type QuizChoice = { label: string; item?: undefined } | { item: PublicItem; label?: undefined };
export interface QuizQuestion { prompt: string; item?: PublicItem; show?: PublicItem[]; showMs?: number; choices: QuizChoice[] }
export interface QuizGame { id: string; kind: QuizKind; questions: QuizQuestion[]; passScore: number; reward: number; timeLimitMs: number; startedAt: string }

// ── 매장 직접 등록 ──
export interface MyStoreItem { id: string; name: string; price: number; img: string | null }
export interface MyStore { id: string; name: string; type: string; intro: string | null; hue: number; status: 'PENDING' | 'APPROVED' | 'HIDDEN'; items: MyStoreItem[] }
export interface MyStores { stores: MyStore[]; minItemsForGames: number; maxItems: number }
export interface QuizAnswer { correct: boolean; answer: number; score: number; done: boolean; reward: number; limitReached: boolean }
export interface MemoryGame { id: string; pairs: number; cards: number; storeId: string | null; timeLimitMs: number; startedAt: string }
export interface FlipResult {
  card: { index: number; item: CardItem }; result: 'first' | 'match' | 'miss'; other: { index: number; item: CardItem } | null;
  matchedPairs: number; flips: number; done: boolean; reward: number; limitReached: boolean; elapsedMs: number;
}
export interface ShootTarget { t: number; itemId: string; spawnMs: number; lane: number; lifeMs: number; boss?: number }
export interface ShootGame { id: string; storeId: string; durationMs: number; targets: ShootTarget[]; startedAt: string; mode?: 'rain' | 'boss' | 'swarm' }
export interface ShootHit { t: number; at: number }
export interface ShootResult { hits: number; submitted: number; totalWon: number; points: number; comboBonus?: number; combos?: number[]; reward: number; limitReached: boolean }

export interface Api {
  readonly mode: 'mock' | 'http';
  /** v10 기능(팝업 광고·경품·찜·후기·타임세일 등) 공용 호출. 경로는 /v1/ 로 시작 */
  raw<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T>;
  summary(): Promise<RewardSummary>;
  ledger(): Promise<LedgerEntry[]>;
  /** 날짜별 적립·사용·잔액 (7·30·90일) */
  pointStats(days: number): Promise<PointStats>;
  claimAttendance(): Promise<RewardSummary>;
  startTimer(): Promise<RewardSummary>;
  claimTimer(): Promise<RewardSummary>;
  reserveTomorrow(): Promise<RewardSummary>;
  claimReserve(): Promise<RewardSummary>;
  exchangeCatalog(): Promise<ExchangeItem[]>;
  exchange(itemId: string): Promise<ExchangeOrder>;
  coupons(): Promise<Coupon[]>;
  linkCode(): Promise<LinkCode>;
  /** 채팅 로그인 뒤 한 번: Matrix OpenID 토큰(저장하지 않음)으로 쇼핑 계정 쿠키를 받는다. 실패해도 채팅은 계속 */
  matrixLogin(accessToken: string): Promise<MatrixAuthResult>;
  ads(): Promise<Ad[]>;
  /** 관리자가 켜고 끈 기능 (없는 키는 켜짐) */
  features(): Promise<Partial<Record<Feature, boolean>>>;
  auction2Rooms(): Promise<Auction2Rooms>;
  auction2Bid(id: string, amount: number): Promise<Auction2Room>;
  /** 한 줄 공지 (관리자가 쓴 긴급 공지·소식, 꺼져 있으면 on:false) */
  news(): Promise<import('../news/ticker.ts').NewsFeed>;
  /** 전국 공연·행사 (서버 캐시, 꺼져 있으면 on:false) */
  events(q?: import('../events/events.ts').EventsQuery): Promise<import('../events/events.ts').EventsFeed>;
  adPointsInfo(): Promise<AdPointsInfo>;
  live(): Promise<LiveOverview>;
  fun(): Promise<FunStatus>;
  funPlay(kind: FunKind): Promise<FunResult>;
  jackpot(): Promise<JackpotResult>;
  farm(): Promise<FarmView>;
  farmPlant(crop: NonNullable<FarmView['crop']>): Promise<FarmView>;
  farmDaily(): Promise<FarmView>;
  farmActivity(): Promise<FarmView>;
  farmWater(count: number): Promise<FarmView>;
  farmHarvest(): Promise<FarmView>;
  raffle(): Promise<RaffleView>;
  raffleClaim(): Promise<RaffleView>;
  missions(): Promise<MissionsView>;
  missionsClaim(): Promise<PointsResult>;
  ranking(period?: 'day' | 'week' | 'month'): Promise<RankingView>;
  invite(): Promise<InviteView>;
  inviteRedeem(code: string): Promise<PointsResult>;
  stamps(): Promise<StampsView>;
  stamp(storeId: string, code?: string): Promise<StampResult>;
  healthClaim(done: number): Promise<PointsResult>;
  lottoDraws(): Promise<LottoDraws>;
  triviaBank(): Promise<TriviaBank>;
  triviaStart(category: string): Promise<TriviaRun>;
  triviaAnswer(runId: string, n: number, choice: number): Promise<TriviaAnswer>;
  badges(): Promise<{ stats: BadgeStats }>;
  triviaReport(runId: string, n: number, reason: TriviaReportReason): Promise<{ ok: true; duplicate: boolean }>;
  /** 지난 24시간 가격 내림 경매 결과 (새것이 위) */
  liveResults(): Promise<import('../auction/results.ts').LiveOutcomes>;
  liveRegister(roundId: string): Promise<LiveResult>;
  liveBuy(roundId: string): Promise<LiveResult>;

  auctions(): Promise<Auction[]>;
  auction(id: string): Promise<Auction>;
  gameConfig(): Promise<GameConfig>;
  activeRound(): Promise<RoundView | null>;
  getRound(id: string): Promise<RoundView>;
  createRound(auctionId: string, bidPrice: string): Promise<RoundView>;
  discount(roundId: string): Promise<RoundView>;
  /** expectedPoints: 포인트 아이템의 확인한 사용 금액(정수). 서버가 다르면 거절, restart는 새 회차를 돌려줌 */
  boost(roundId: string, item: ItemKind | 'restart', expectedPoints?: number): Promise<RoundView>;

  videoFeed(): Promise<VideoItem[]>;
  startVideo(videoId: string): Promise<VideoSession>;
  heartbeat(sessionId: string, input: HeartbeatInput): Promise<HeartbeatResult>;
  endVideo(sessionId: string, positionMs: number): Promise<HeartbeatResult>;

  stores(): Promise<StoreCatalog>;
  miniStatus(): Promise<MiniStatus>;
  memoryStart(storeId: string | null, pairs: number): Promise<MemoryGame>;
  memoryFlip(gameId: string, index: number): Promise<FlipResult>;
  quizStart(kind?: QuizKind): Promise<QuizGame>;
  quizAnswer(gameId: string, q: number, choice: number): Promise<QuizAnswer>;
  shootStart(storeId: string, mode?: 'rain' | 'boss' | 'swarm'): Promise<ShootGame>;
  shootFinish(gameId: string, hits: ShootHit[]): Promise<ShootResult>;

}

export class ApiFailure extends Error implements ApiError {
  code: string; status: number; retryAfterMs?: number;
  constructor(e: ApiError) { super(e.message); this.code = e.code; this.status = e.status; this.retryAfterMs = e.retryAfterMs; }
}

/** 변경 요청마다 새 멱등키. 재시도 시에는 같은 키를 재사용해야 한다. */
/** 까까 텃밭 (서버 판정, 물방울은 텃밭 전용) */
export interface FarmView {
  crop: 'tomato' | 'berry' | 'potato' | 'apple' | null; grow: number; drops: number; lastDay: string; streak: number; harvests: number;
  activityReady: number; activityToday: number; got?: number; used?: number; points?: number; credited?: number; balance?: number;
}
/** 매일 포인트: 하루 한 번, 누구나 같은 값. tickets는 이번 주에 받은 날 수 */
export interface RaffleView { tickets: number; cap: number; dayPoints: number; claimedToday: boolean; credited?: number }

export const newIdempotencyKey = () => crypto.randomUUID();

/** 매장 광고 포인트 안내 (1P = 1원, 입금 확인형) */
export interface AdPointsInfo { company: string; pointWon: number; dailyPrice: number; minOrder: number; maxOrder: number; maxDays: number; bank: string | null; contact: string | null }

export type TriviaReportReason = 'wrong_answer' | 'two_answers' | 'typo' | 'photo' | 'other';
export interface BadgeStats { attendance: number; quizAnswered: number; quizCorrect: number; quizCategories: number; quizPerfect: number; auctionWins: number; liveEntries: number; liveWins: number; videos: number; miniGames: number;
  /** 쇼핑·연속 출석 (옛 서버는 없음): 끝난 주문, 주문한 가게 수, 완성한 도장판, 가장 길게 이어진 출석 */ orders?: number; shops?: number; stampCards?: number; streak?: number;
  /** 커뮤니티 배지(boardrank가 켜진 서버만 준다) */ posts?: number; photoPosts?: number; longPosts?: number; comments?: number; boardDays?: number }

export type Feature = 'talkverify' | 'mallrich' | 'photoblocks' | 'pointmini' | 'boardrank' | 'surveyplus' | 'cardduel' | 'boardplay' | 'shopstamps' | 'goodsshop' | 'giftshop' | 'referralcash' | 'adtarget' | 'shoptalk' | 'stats' | 'regulars' | 'membership' | 'referral2' | 'lineads' | 'shopdocs' | 'welcome' | 'todaypoints' | 'tableorder' | 'partnercoupon' | 'mallqueue' | 'mallstaff' | 'bulkprice' | 'adslots' | 'shoplayout' | 'placestock' | 'malljobs' | 'actevents' | 'talkpoints' | 'adpoints' | 'todaygames' | 'adagency' | 'shopdeals' | 'shopqr' | 'slots' | 'shopreviews' | 'mehome' | 'liveauction' | 'pay' | 'activity' | 'market' | 'aichat' | 'work' | 'community' | 'story' | 'cards' | 'deals' | 'apppoints' | 'donate' | 'emoticon' | 'talkgift' | 'envelope' | 'shopmall' | 'shoporders' | 'auction2' | 'goals' | 'auction' | 'live' | 'mini' | 'quiz' | 'video' | 'fun' | 'attendance' | 'timer' | 'exchange' | 'arcade' | 'badges' | 'news' | 'events' | 'missions' | 'ranking' | 'invite' | 'stamps' | 'health' | 'inbox' | 'popupAds' | 'prizes' | 'favorites' | 'reviews' | 'timesale' | 'season' | 'levels' | 'map' | 'perks' | 'codes' | 'poll' | 'cashback' | 'rankBonus' | 'mall' | 'assistant' | 'translate' | 'aiSummary' | 'ranks';
export interface GoalsDaily { day: string; tasks: { id: string; name: string; href: string; target: number; count: number; done: boolean }[]; bonus: number; complete: boolean; claimed: boolean }
export interface GoalsTeam { canClaim: boolean; team: null | { code: string; week: string; endsAt: string; metric: 'games' | 'checkins'; target: number; perMemberCap: number; sum: number; contributors: number; complete: boolean; bonus: number; active: boolean; myContribution: number; members: { nickname: string; contribution: number }[] }; claimed: boolean }
export interface GoalsClips { rows: { itemId: string; name: string; price: number; storeId: string; storeName: string; expiresAt: string }[] }
export type { NewsFeed, NewsItem } from '../news/ticker.ts';

/** v9 작은 기능 (서버 Extras.php 와 같은 모양) */
export interface PointsResult { credited: number; balance: number }
export interface MissionsView { day: string; missions: { id: string; name: string; href: string; done: boolean }[]; bonus: number; claimed: boolean }
export interface RankingView { period?: 'day' | 'week' | 'month'; since?: string; week: string; top: { rank: number; name: string; points: number; me: boolean }[]; me: { name: string; points: number; rank: number | null } }
/** 커뮤니티 순위: 점수는 서버가 원장의 글·댓글로 센다. level은 활동 계급 번호 */
export interface BoardRankView { period: 'day' | 'week' | 'month'; since: string; score: Record<'post' | 'media' | 'blog' | 'comment', number>; top: { rank: number; name: string; level: number; score: number; me: boolean }[]; me: { score: number; rank: number | null; level: number } }
export interface InviteView { code: string; invited: number; max: number; points: number; redeemed: boolean; /** 내가 초대 포인트를 쓸 수 있는지(톡 회원은 서버 스위치). 옛 서버는 없음 */ open?: boolean }
export interface StampsView { goal: number; points: number; stampedToday: boolean; qr?: boolean; stores: { storeId: string; stamps: number; rewards: number }[];
  /** 쇼핑몰 가게 도장(끝난 주문을 서버가 셈). shopstamps가 켜졌을 때만. ready: 포인트를 받을 수 있는 도장판 수 */ shops?: ShopStampCard[] }
export interface ShopStampCard { shopId: string; name: string; stamps: number; rewards: number; ready: number }
export interface StampResult extends PointsResult { storeId: string; stamps: number; rewards: number }
/** 로또 역대 당첨 번호: [회차, 날짜, n1..n6, 보너스]. sample=true면 개발용 예시 */
export interface LottoDraws { source: string; count: number; draws: [number, string, number, number, number, number, number, number, number][]; sample?: boolean; /** 공식 자료를 마지막으로 잘 받은 때 */ checkedAt?: string | null }
/** 이색 경매: 마감 전에는 결과·공개 원문이 없고, 공개 최고가는 candy에만 있다. */
export type Auction2Mode = 'sealed' | 'unique' | 'candy' | 'reverse' | 'japan';
export interface Auction2Room {
  id: string; mode: Auction2Mode; item: { name: string; emoji: string }; status: 'live' | 'ended';
  startPrice: number; step: number; maxAmount: number; winPoints: number;
  startsAt: string; windowAt: string; latestAt: string; participantCount: number; myAmounts: number[];
  commitment?: string; top?: number | null; leader?: string | null; leaderMe?: boolean;
  endsAt?: string; winner?: string | null; winnerMe?: boolean; price?: number | null; awardedPoints?: number;
  reveal?: { endMs: number; nonce: string };
  /** 역경매: 한 번에 내릴 수 있는 폭. 버티기: 지금 단계와 그 값, 단계가 끝나는 시각, 남은 사람 수, 내가 남아 있는지와 이 단계를 눌렀는지 */
  drop?: number; stage?: number; stages?: number; stagePrice?: number; stageEndsAt?: string; alive?: number; meIn?: boolean; pressed?: boolean;
}
export interface Auction2Rooms { now: string; nickname: string | null; rooms: Auction2Room[]; history: Partial<Record<Auction2Mode, Auction2Room[]>> }
