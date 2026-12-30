/**
 * 브라우저 안에서 도는 mock 서버. 실제 까까바 서버·DB·영상 저장소가 아니다.
 * 서버 권위 규칙(서버 시간, 엔진 판정, 멱등, 한도)을 실제 서버와 같은 순서로 흉내 내서
 * 화면 흐름과 계약을 검증하는 용도다. 상태는 localStorage에 저장한다 (개발용).
 */
import { applyDiscount, applyTolerance, cryptoRatePicker, type Round } from '@shopping-game/engine';
import { DEV_POLICY as C, kstDay } from '../config.ts';
import {
  ApiFailure, type Api, type Auction, type ExchangeOrder, type HeartbeatInput, type HeartbeatResult,
  type ItemKind, type LedgerEntry, type RewardSummary, type RoundView, type VideoItem, type VideoSession,
} from './types.ts';
import { addInterval, covered } from './intervals.ts';
import { earnedOf, pointStats } from './point-stats.ts';
import { socialMock, type SocialStore } from './social-mock.ts';
import { MarketMock } from '../market/mock.ts';
import catalog from '../../../../data/catalog.json';
import auctionMeta from '../../../../data/auctions.json';
import adData from '../../../../data/ads.json';
import eventSample from '../../../../data/events-sample.json';
import { addDays, filterEvents, kstDate, REGIONS, type EventItem, type EventsQuery } from '../events/events.ts';
import { liveId as liveIdOf, liveStart, liveView, periodMs, type LiveStored } from './live-sim.ts';
import { makeQuestion, memoryLayout, shootSchedule, tierPoints, validHits, SHOOT_MODES, type ShootMode } from './minigames.ts';
import { comboOf } from './combo.ts';
import { CROPS, activityDrops, claimDaily, harvest as farmHarvest, newFarm, plant, water, type FarmState } from '../farm/farm.ts';
import { ordersMock } from './orders-mock.ts';
import { sampleRows } from '../lotto/stats.ts';
import { liveFeedSample } from './live-feed-sample.ts';
import { prizeMock } from './prize-mock.ts';
import { haggleMock } from './haggle-mock.ts';
import { bidMock } from './bid-mock.ts';
import type { FarmView, RaffleView, MissionsView, PointsResult, RankingView, InviteView, StampsView, ShopStampCard, StampResult } from './types.ts';
import { perksMock, type PerkCtx } from '../perks/mock.ts';
import { MISSIONS, MISSION_BONUS, INVITE_MAX, INVITE_POINTS, STAMP_GOAL, STAMP_POINTS, HEALTH_MIN, HEALTH_POINTS, maskName, mondayOf, pickMissions, validCode } from '../extras/extras.ts';
import type { AdPointsInfo, JackpotResult, Ad, FunKind, TriviaAnswer, TriviaRun, TriviaReportReason, BadgeStats, CardItem, EasyKind, FlipResult, MemoryGame, MiniStatus, MyStore, QuizAnswer, QuizGame, QuizKind, ShootGame, ShootHit, ShootResult, StoreCatalog } from './types.ts';

const BASE_STORES = catalog.stores as StoreCatalog['stores'];
const toItems = (stores: StoreCatalog['stores']) => new Map<string, CardItem>(stores.flatMap((s) => s.items.map((i) => [i.id, { id: i.id, name: i.name, price: i.price, img: i.img ?? null, emoji: i.emoji, storeName: s.name, hue: s.hue }] as const)));
interface MemorySession { id: string; pairs: number; layout: string[]; matched: Set<number>; open: number | null; flips: number; startedAt: number; done: boolean }
interface ShootSession { id: string; targets: ShootGame['targets']; startedAt: number; done: boolean }

interface StoredRound {
  id: string; auctionId: string; P: string; B: string; C: string; T: string;
  status: Round['status']; requestCount: number; nextRequestAt: number;
  items: Record<ItemKind, boolean>; events: RoundView['events']; holds: string[]; rewarded: boolean; shield?: boolean; startedAt?: number;
}
interface VideoState { intervals: [number, number][] }
interface Session { id: string; videoId: string; token: string; lastSeq: number; lastAt: number; lastPos: number; lastState: string; ended: boolean }
interface State {
  goals?: import('./goals-mock.ts').GoalsMockState;
  ledger: LedgerEntry[]; points: number; coupons: number; couponHolds: Record<string, number>;
  attendance: { lastDay: string | null; streak: number };
  timer: { nextClaimAt: number | null; day: string; claimed: number };
  video: { day: string; done: number; perVideo: Record<string, VideoState> };
  earn?: { day: string; byCat: Record<string, number>; total: number };
  coupons2?: { id: string; title: string; faceValueWon: number; code: string; status: 'HELD' | 'ISSUED'; at: string }[];
  link?: { code: string; expiresAt: number } | null;
  reserve: { reservedFor: string | null };
  game: { day: string; wins: number };
  mini?: { day: string; memory: number; shoot: number; quiz?: number } & Partial<Record<EasyKind, number>>;
  myStores?: MyStore[];
  live?: Record<string, LiveStored>;
  fun?: { day: string; done: Partial<Record<FunKind, { prize: number; slot: number | null; credited: number }>>; spins?: number };
  trivia?: { day: string; runs: number; stats: Record<string, { answered: number; correct: number; best: number }>; cur: { id: string; cat: string; ans: number[]; picks: (number | null)[]; earned: number } | null };
  reports?: string[];
  farm?: FarmState & { actDay?: string; actGiven?: number };
  raffle?: { days: string[] };
  extras?: { claims: string[]; invite?: string; invited?: number; stamps: Record<string, { stamps: number; rewards: number }> };
  rounds: Record<string, StoredRound>;
  activeRoundId: string | null;
  orders: ExchangeOrder[];
  seq: number;
}

const KEY = 'kkb-mock-v4'; // v4: 포인트 정책이 바뀌어 새 저장소
const fresh = (): State => ({
  ledger: [], points: 0, coupons: C.game.startCoupons, couponHolds: {},
  attendance: { lastDay: null, streak: 0 },
  timer: { nextClaimAt: null, day: '', claimed: 0 },
  video: { day: '', done: 0, perVideo: {} },
  reserve: { reservedFor: null }, game: { day: '', wins: 0 },
  rounds: {}, activeRoundId: null, orders: [], seq: 0,
});

const AUCTIONS: Auction[] = auctionMeta.items.map((a, i) => ({
  id: a.id, name: a.name, category: a.category, startPrice: String(a.startPrice), purchaseRatePermille: C.game.purchaseRatePermille,
  thumb: a.category, hue: (i * 47 + 262) % 360, emoji: a.emoji, detail: a.detail,
  ...((x: { img?: string; credit?: string; source?: string }) => ({ img: x.img, photos: x.img ? [x.img] : [], credit: x.credit, sourceUrl: x.source }))(a as unknown as { img?: string }),
  spec: (a as { spec?: Auction['spec'] }).spec,
}));

const VIDEOS: VideoItem[] = [
  { id: 'v1', title: '동네 빵집 오늘의 갓 구운 빵', store: '성수 베이커리', durationMs: 35_000, hue: 32, tag: '맛집' },
  { id: 'v2', title: '겨울 패딩 3벌 비교 착용', store: '망원 셀렉트숍', durationMs: 48_000, hue: 222, tag: '패션' },
  { id: 'v3', title: '전통시장 제철 귤 고르는 법', store: '청과 상회', durationMs: 25_000, hue: 28, tag: '시장' },
  { id: 'v4', title: '5분 완성 에어프라이어 간식', store: '까까바 키친', durationMs: 42_000, hue: 150, tag: '레시피' },
  { id: 'v5', title: '새로 연 동네 꽃집 둘러보기', store: '연남 플라워', durationMs: 30_000, hue: 330, tag: '매장' },
  { id: 'v6', title: '무선 청소기 흡입력 실험', store: '가전 리뷰', durationMs: 55_000, hue: 200, tag: '광고', ad: true },
];

/** PHP crc32와 같은 값 (룰렛 매장 순서를 서버와 맞춤) */
function crc32(str: string): number {
  let c = ~0; const b = new TextEncoder().encode(str);
  for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return (~c) >>> 0;
}
const CATEGORY: Record<string, string> = { activity: 'activity', goals: 'goals', lounge: 'lounge', attendance: 'attendance', timer: 'timer', reserve: 'etc', video: 'video', mini: 'mini', quiz: 'quiz', game: 'auction', live: 'auction', gift: 'gift', roulette: 'roulette', fortune: 'fortune', jackpot: 'jackpot', farm: 'farm', mission3: 'mission', invite: 'invite', invited: 'invite', stamp: 'stamp', health: 'health', perk: 'perk', bonuscode: 'code', cashback: 'cashback' };
const EXEMPT = ['attendance', 'attendance-week', 'merge', 'admin', 'raffle', 'rankbonus'];
const fail = (status: number, code: string, message: string, retryAfterMs?: number): never => {
  throw new ApiFailure({ status, code, message, retryAfterMs });
};
const delay = () => new Promise((r) => setTimeout(r, 120 + Math.random() * 180));
const rid = () => crypto.randomUUID();

export class MockApi implements Api {
  readonly mode = 'mock' as const;
  private market?: MarketMock;
  private adAt?: { id: string; at: number };
  async raw<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const p = path.split('?')[0]!;
    if (p.startsWith('/v1/goals/')) {
      const { goalsMock } = await import('./goals-mock.ts');
      try {
        return goalsMock({ state: (this.s.goals ??= { claims: [], clips: [] }), enabled: (await this.features()).goals, now: this.now(), stores: (await this.stores()).stores,
          count: (task, start, end) => {
            // 미리보기의 기존 지급 기록만 사용한다. 실제 판 수 판정은 PHP 완료 세션을 따른다.
            const prefixes: Record<string, string[]> = { checkin: ['attendance:'], game3: ['mini:'], quiz: ['quiz:'], video: ['video:'], auctionVisit: ['live:join:', 'game:'] };
            if (task === 'storeVisit') return this.ex().claims.includes(`stamp:${kstDay(start)}`) ? 1 : 0;
            return this.s.ledger.filter((e) => Date.parse(e.at) >= start && Date.parse(e.at) < end && (prefixes[task] ?? []).some((prefix) => e.id.startsWith(prefix))).length;
          }, room: () => { this.rollDay(); return Math.min(C.daily.total - this.s.earn!.total, 800 - (this.s.earn!.byCat.goals ?? 0)); },
          credit: (a, r, k) => this.credit(a, r, k), save: () => this.save(),
        }, method, p, (body ?? {}) as Record<string, unknown>) as T;
      } catch (e) { const x = e as { code: string; status: number; message: string }; throw new ApiFailure(x); }
    }
    if (p.startsWith('/v1/auction2/')) {
      const { auction2Mock } = await import('./auction2-mock.ts');
      let nick = ''; try { nick = localStorage.getItem('kkb-nick') ?? ''; } catch { /* 닉네임 없음 */ }
      return await auction2Mock.call(method, p, (body ?? {}) as Record<string, unknown>, nick, (await this.features()).auction2) as T;
    }
    if (p.startsWith('/v1/bid/')) { await delay(); const nick = (() => { try { return localStorage.getItem('kkb-nick') ?? '나'; } catch { return '나'; } })();
      try { return bidMock(method, p, (body ?? {}) as object, nick) as T; } catch (e) { const x = e as { code: string; status: number; message: string }; throw new ApiFailure({ code: x.code, status: x.status, message: x.message }); } }
    if (p.startsWith('/v1/mall') || p.startsWith('/v1/orders')) {
      const m = await import('../mall/mock.ts'), id = /^\/v1\/orders\/([\w-]+)\/cancel$/.exec(p)?.[1];
      if (p.startsWith('/v1/mall') || m.mallOrders().some((o) => o.id === id)) { await delay(); try { return m.mallMock(method, id ? `/v1/mall/orders/${id}/cancel` : p, (body ?? {}) as Record<string, unknown>) as T; } catch (e) { const x = e as { code: string; status: number; message: string }; throw new ApiFailure({ code: x.code, status: x.status, message: x.message }); } }
      if (p === '/v1/orders' && method === 'GET') { const r = ordersMock(method, p, {}, (await this.stores()).stores) as { rows: unknown[] }; return { rows: [...m.mallOrders().map((o) => ({ ...o, storeId: '' })), ...r.rows] } as T; }
    }
    if (p.startsWith('/v1/orders')) { await delay(); try { return ordersMock(method, p, (body ?? {}) as Record<string, unknown>, (await this.stores()).stores) as T; } catch (e) { const x = e as { code: string; status: number; message: string }; throw new ApiFailure({ code: x.code, status: x.status, message: x.message }); } }
    if (p.startsWith('/v1/deals')) { await delay(); const { dealMock } = await import('./deal-mock.ts');
      try { return dealMock(method, p, (body ?? {}) as Record<string, unknown>, this.now()) as T; } catch (e) { throw new ApiFailure(e as ConstructorParameters<typeof ApiFailure>[0]); } }
    if (p === '/v1/rewards/earned') { await delay(); return earnedOf(this.s.ledger, this.now()) as T; }
    if (p.startsWith('/v1/donations')) { await delay(); const { donateMock } = await import('./donate-mock.ts');
      try { return donateMock(method, p, (body ?? {}) as Record<string, unknown>, { now: this.now(), points: () => this.s.points, credit: (a, r, k) => { this.credit(a, r, k); this.save(); } }) as T; } catch (e) { throw new ApiFailure(e as ConstructorParameters<typeof ApiFailure>[0]); } }
    if (p.startsWith('/v1/points/app') || p === '/v1/link/unlink') { await delay(); const { pointSendMock } = await import('./point-send-mock.ts');
      try { return pointSendMock(method, p, (body ?? {}) as Record<string, unknown>, { now: this.now(), coded: !!this.s.link, points: () => this.s.points, credit: (a, r, k) => { this.credit(a, r, k); this.save(); } }) as T; } catch (e) { throw new ApiFailure(e as ConstructorParameters<typeof ApiFailure>[0]); } }
    if (p === '/v1/ranks') { await delay(); return (await import('./rank-mock.ts')).rankMock(this.s.ledger.reduce((n, e) => n + Math.max(0, e.amount), 0)) as T; }
    if (p.startsWith('/v1/activity/mini-')) { await delay(); const { miniMock } = await import('./mini-mock.ts');
      try { return miniMock(p, (body ?? {}) as Record<string, unknown>, { day: kstDay(this.now()), points: () => this.s.points, has: (k) => this.s.ledger.some((e) => e.id === k), credit: (a, r, k) => { const n = this.credit(a, r, k); this.save(); return n; } }) as T; } catch (e) { throw new ApiFailure(e as ConstructorParameters<typeof ApiFailure>[0]); } }
    if (p === '/v1/activity/ad-start') { this.adAt = { id: String((body as { id?: unknown })?.id), at: Date.now() }; return { seconds: 10 } as T; }
    if (p === '/v1/activity/ad-done') { await delay(); const id = String((body as { id?: unknown })?.id), was = this.adAt; if (was?.id !== id || Date.now() - was.at < 9_500) fail(400, 'AD_TOO_SOON', '광고를 끝까지 봐 주세요'); this.adAt = undefined; const n = this.credit(100, '광고 보기', `ctxad:view:${id}:${kstDay(this.now())}`); this.save(); return { credited: n, balance: this.s.points } as T; }
    if (p === '/v1/activity/ad-shown') return { credited: 0, balance: this.s.points } as T;
    if (p === '/v1/activity') { await delay(); const { activityMock } = await import('./activity-mock.ts');
      try { return activityMock(method, (body ?? {}) as Record<string, unknown>, { day: kstDay(this.now()), points: () => this.s.points, has: (k) => this.s.ledger.some((e) => e.id === k), credit: (a, r, k) => { const n = this.credit(a, r, k); this.save(); return n; } }) as T; } catch (e) { throw new ApiFailure(e as ConstructorParameters<typeof ApiFailure>[0]); } }
    if (p.startsWith('/v1/emoticons')) { await delay(); const { emoticonMock } = await import('./emoticon-mock.ts');
      try { return emoticonMock(method, p, (body ?? {}) as Record<string, unknown>, { points: () => this.s.points, credit: (a, r, k) => { this.credit(a, r, k); this.save(); } }) as T; } catch (e) { throw new ApiFailure(e as ConstructorParameters<typeof ApiFailure>[0]); } }
    if (p.startsWith('/v1/talk-gifts') || p.startsWith('/v1/envelopes')) { await delay(); const { giftMock } = await import('./gift-mock.ts');
      try { return giftMock(method, p, (body ?? {}) as Record<string, unknown>, { now: this.now(), points: () => this.s.points, credit: (a, r, k) => { this.credit(a, r, k); this.save(); } }) as T; } catch (e) { throw new ApiFailure(e as { code: string; status: number; message: string }); } }
    if (p.startsWith('/v1/stamps/shop/')) return await this.shopStampClaim(p.slice(16)) as T;
    if (p === '/v1/me/withdraw') { await delay(); return { ok: true } as T; }
    if (p === '/v1/me/nickname') { await delay(); return { nickname: String((body as { nickname?: string })?.nickname ?? '') } as T; }
    if (p === '/v1/feed/live') { await delay(); return liveFeedSample() as T; }
    if (p.startsWith('/v1/haggle/')) { await delay(); const nick = (() => { try { return localStorage.getItem('kkb-nick') ?? '나'; } catch { return '나'; } })();
      try { return haggleMock(method, p, (body ?? {}) as Record<string, unknown>, nick) as T; } catch (e) { const x = e as { code: string; status: number; message: string }; throw new ApiFailure({ code: x.code, status: x.status, message: x.message }); } }
    if (p === '/v1/lounge/clear' && method === 'POST') { await delay(); const b = (body ?? {}) as { game?: string; ms?: number }; const d = kstDate(); const x = this.ex() as { lounge?: Record<string, number> }; x.lounge ??= {};
      const n = x.lounge[d] ?? 0; if (b.game !== 'breakout' || n >= C.lounge.dailyLimit || (b.ms ?? 0) < 20_000) return { credited: 0, points: this.s.points, left: Math.max(0, C.lounge.dailyLimit - n) } as T;
      x.lounge[d] = n + 1; const credited = this.credit(C.lounge.breakout, '벽돌 깨기 판 완성', `lounge:${d}:${n}`); this.save(); return { credited, points: this.s.points, left: C.lounge.dailyLimit - n - 1 } as T; }
    if (p.startsWith('/v1/prize/') || p.startsWith('/v1/wallet')) { await delay(); const cat = await this.stores();
      try { return prizeMock(method, path, (body ?? {}) as Record<string, unknown>, cat.stores) as T; } catch (e) { const x = e as { code: string; status: number; message: string }; throw new ApiFailure({ code: x.code, status: x.status, message: x.message }); } }
    if (p.startsWith('/v1/profile') || p === '/v1/gifts') {
      await delay();
      const x = this.ex() as NonNullable<State['extras']> & { social?: SocialStore };
      const nick = (() => { try { return localStorage.getItem('kkb-nick'); } catch { return null; } })();
      const earned = () => this.s.ledger.filter((e) => e.amount > 0 && !e.id.startsWith('merge:') && !e.id.startsWith('pgift:')).reduce((a, e) => a + e.amount, 0);
      try {
        return socialMock({ st: (x.social ??= {}), nick, points: () => this.s.points, earned, credit: (a, r, k) => this.credit(a, r, k), save: () => this.save(), now: () => this.now() },
          method, path, (body ?? {}) as Record<string, unknown>) as T;
      } catch (e) { const z = e as { code: string; status: number; message: string }; throw new ApiFailure({ code: z.code, status: z.status, message: z.message }); }
    }
    if (p === '/v1/ranking/board') { await delay(); return (await import('./activity-mock.ts')).boardRankMock(/period=(day|month)/.exec(path)?.[1], kstDay(this.now())) as T; }
    if (p === '/v1/ranking') { const period = /period=(day|month)/.exec(path)?.[1] as 'day' | 'month' | undefined; return this.ranking(period) as Promise<T>; }
    if (p.startsWith('/v1/perks')) {
      await delay();
      const x = this.ex() as NonNullable<State['extras']> & { perks?: PerkCtx['st'] };
      return perksMock({ ledger: this.s.ledger, credit: (a, r, k) => this.credit(a, r, k), claims: x.claims, points: () => this.s.points, save: () => this.save(),
        st: (x.perks ??= {}), today: () => { const d = this.rollDay(); void d; const e = this.s.earn!; return { earned: e.total, cap: C.daily.total,
          byCategory: Object.fromEntries(Object.entries(C.daily.caps).map(([k, cap]) => [k, { earned: e.byCat[k] ?? 0, cap }])) }; } }, method, p, (body ?? {}) as object) as T;
    }
    return (this.market ??= new MarketMock()).route<T>(method, path, body);
  }
  private s: State;
  private sessions = new Map<string, Session>();
  private pick = cryptoRatePicker();
  private autoTimer = 0;
  private memory = new Map<string, MemorySession>();
  private shoot = new Map<string, ShootSession>();
  private quiz = new Map<string, { kind: QuizKind; answers: number[]; given: number[]; startedAt: number; done: boolean }>();

  constructor() {
    let loaded: State | null = null;
    try { loaded = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { loaded = null; }
    this.s = loaded && typeof loaded === 'object' && 'ledger' in loaded ? loaded : fresh();
    this.autoTimer = window.setInterval(() => this.autoTick(), 1000);
  }
  dispose() { clearInterval(this.autoTimer); }
  reset() { this.s = fresh(); this.save(); }

  private save() { localStorage.setItem(KEY, JSON.stringify(this.s)); }
  private now() { return Date.now(); } // mock의 "서버 시간"
  private rollDay() {
    const d = kstDay(this.now());
    if (this.s.timer.day !== d) { this.s.timer.day = d; this.s.timer.claimed = 0; }
    if (this.s.video.day !== d) { this.s.video.day = d; this.s.video.done = 0; }
    if (!this.s.earn || this.s.earn.day !== d) this.s.earn = { day: d, byCat: {}, total: 0 };
    if (this.s.game.day !== d) { this.s.game.day = d; this.s.game.wins = 0; }
    return d;
  }
  /** append-only 원장. sourceKey 중복이면 지급하지 않는다 (unique source_key). */
  private credit(amount: number, reason: string, sourceKey: string): number {
    if (this.s.ledger.some((e) => e.id === sourceKey)) return 0;
    const prefix = sourceKey.split(':')[0]!;
    let cat: string | null = null;
    if (amount > 0 && !EXEMPT.includes(prefix)) { // 하루 상한 (서버 Ledger::credit과 같은 규칙)
      this.rollDay();
      const e = this.s.earn!;
      cat = CATEGORY[prefix] ?? 'etc';
      const room = Math.min(C.daily.total - e.total, (C.daily.caps[cat] ?? Infinity) - (e.byCat[cat] ?? 0));
      amount = Math.min(amount, Math.max(0, room));
      if (amount === 0) return 0;
    }
    this.s.points += amount;
    if (this.s.points < 0) fail(422, 'INSUFFICIENT_POINTS', '포인트가 부족합니다');
    this.s.ledger.unshift({ id: sourceKey, at: new Date(this.now()).toISOString(), amount, reason, balanceAfter: this.s.points });
    if (cat) { const e = this.s.earn!; e.total += amount; e.byCat[cat] = (e.byCat[cat] ?? 0) + amount; }
    return amount;
  }

  async summary(): Promise<RewardSummary> { await delay(); return this.snapshot(); }
  private snapshot(): RewardSummary {
    const d = this.rollDay(), s = this.s, now = this.now();
    const yesterday = kstDay(now - 86_400_000);
    const streakAlive = s.attendance.lastDay === d || s.attendance.lastDay === yesterday;
    const t = s.timer;
    const timerState = t.claimed >= C.timer.dailyLimit ? 'limit' : t.nextClaimAt === null ? 'idle' : now >= t.nextClaimAt ? 'claimable' : 'running';
    return {
      points: s.points, coupons: s.coupons - Object.values(s.couponHolds).reduce((a, b) => a + b, 0),
      payoutEnabled: false, policyVersion: C.version,
      attendance: { streak: streakAlive ? s.attendance.streak : 0, todayClaimed: s.attendance.lastDay === d, rewards: [...C.attendanceRewards], periodLabel: '하루라도 빠지면 1일차부터 다시 시작해요', weekBonus: C.attendanceWeekBonus },
      timer: { state: timerState, nextClaimAt: t.nextClaimAt ? new Date(t.nextClaimAt).toISOString() : null, claimedToday: t.claimed, dailyLimit: C.timer.dailyLimit, reward: C.timer.reward, intervalSec: C.timer.intervalSec },
      video: { todayVideos: s.video.done, dailyLimit: C.video.dailyLimit, points: C.video.points, adPoints: C.video.adPoints },
      reserve: { state: s.reserve.reservedFor === null ? 'none' : s.reserve.reservedFor <= d ? 'claimable' : 'reserved', reward: C.reserveReward },
      game: { todayWins: s.game.wins, winReward: C.game.winReward, dailyWinRewardLimit: C.game.dailyWinRewardLimit },
      today: { earned: s.earn!.total, cap: C.daily.total, byCategory: Object.fromEntries(Object.entries(C.daily.caps).map(([k, cap]) => [k, { earned: s.earn!.byCat[k] ?? 0, cap }])) },
      linked: false,
    };
  }

  async ledger() { await delay(); return this.s.ledger.slice(0, 100); }
  async pointStats(days: number) { await delay(); return pointStats(this.s.ledger, this.s.points, this.now(), days); }

  async claimAttendance() {
    await delay();
    const d = this.rollDay(), a = this.s.attendance;
    if (a.lastDay === d) fail(409, 'ALREADY_CLAIMED', '오늘 출석은 이미 받았어요');
    const continued = a.lastDay === kstDay(this.now() - 86_400_000);
    a.streak = continued ? (a.streak % 7) + 1 : 1;
    a.lastDay = d;
    this.credit(C.attendanceRewards[a.streak - 1]!, `출석 ${a.streak}일차`, `attendance:${d}`);
    if (a.streak === 7) this.credit(C.attendanceWeekBonus, '출석 7일 완성 보너스', `attendance-week:${d}`);
    this.save();
    return this.snapshot();
  }

  async startTimer() {
    await delay();
    this.rollDay();
    if (this.s.timer.nextClaimAt !== null) fail(409, 'TIMER_RUNNING', '타이머가 이미 돌고 있어요');
    this.s.timer.nextClaimAt = this.now() + C.timer.intervalSec * 1000;
    this.save();
    return this.snapshot();
  }

  async claimTimer() {
    await delay();
    const d = this.rollDay(), t = this.s.timer, now = this.now();
    if (t.claimed >= C.timer.dailyLimit) fail(409, 'DAILY_LIMIT', '오늘 받을 수 있는 횟수를 다 썼어요');
    if (t.nextClaimAt === null) fail(409, 'TIMER_NOT_STARTED', '먼저 타이머를 시작하세요');
    if (now < t.nextClaimAt!) fail(409, 'TOO_EARLY', '아직 받을 수 없어요', t.nextClaimAt! - now);
    t.claimed += 1;
    this.credit(C.timer.reward, '20분 타임 혜택', `timer:${d}:${t.claimed}`);
    t.nextClaimAt = t.claimed >= C.timer.dailyLimit ? null : now + C.timer.intervalSec * 1000;
    this.save();
    return this.snapshot();
  }

  async reserveTomorrow() {
    await delay();
    const tomorrow = kstDay(this.now() + 86_400_000);
    if (this.s.reserve.reservedFor) fail(409, 'ALREADY_RESERVED', '이미 예약했어요');
    this.s.reserve.reservedFor = tomorrow;
    this.save();
    return this.snapshot();
  }

  async claimReserve() {
    await delay();
    const d = this.rollDay(), r = this.s.reserve;
    if (!r.reservedFor || r.reservedFor > d) fail(409, 'NOT_YET', '예약한 날에 받을 수 있어요');
    this.credit(C.reserveReward, '내일 받기 예약 보상', `reserve:${r.reservedFor}`);
    r.reservedFor = null;
    this.save();
    return this.snapshot();
  }

  async exchangeCatalog() { await delay(); return C.exchange.map((e) => ({ ...e })); }

  /** 게임 아이템 할인권만 바꾼다 */
  async exchange(itemId: string) {
    await delay();
    const item = C.exchange.find((e) => e.id === itemId) ?? fail(422, 'UNKNOWN_ITEM', '없는 교환 상품입니다');
    if (this.s.points < item.costPoints) fail(422, 'INSUFFICIENT_POINTS', '포인트가 부족해요');
    const id = rid();
    this.credit(-item.costPoints, `교환: ${item.title}`, `exchange:${id}`);
    this.s.coupons += 1;
    const order: ExchangeOrder = { id, itemId, status: 'SETTLED', couponCode: null };
    this.s.orders.unshift(order);
    this.save();
    return order;
  }
  // ───────── 실시간 경매 (mock: 이 기기 혼자 참가) ─────────
  private liveSt(id: string): LiveStored { const m = (this.s.live ??= {}); return (m[id] ??= { entries: [], registered: false }); }
  private liveView(start: number) { return liveView(start, this.now(), auctionMeta.items, this.s.live?.[liveIdOf(start)]); }
  async live() {
    await delay();
    const now = this.now(), cur = Math.floor(now / periodMs) * periodMs;
    const L = C.live;
    return { now: new Date(now).toISOString(), current: this.liveView(cur), next: this.liveView(cur + periodMs),
      policy: { joinPoints: L.joinPoints, winPoints: L.winPoints, preMin: L.preMin, periodMin: L.periodMin } };
  }
  async liveResults() {
    await delay();
    const now = this.now(), cur = Math.floor(now / periodMs) * periodMs, rounds = [];
    for (let i = 0; i <= 86_400_000 / periodMs; i++) {
      const r = this.liveView(cur - i * periodMs);
      if (!r.winner || r.status !== 'ended') continue;
      rounds.push({ id: r.id, startsAt: r.startsAt, item: { id: r.item.id, name: r.item.name, category: r.item.category, emoji: r.item.emoji, img: r.item.img },
        startPrice: r.startPrice, winPrice: r.winner.price, winner: r.winner.kind });
    }
    return { now: new Date(now).toISOString(), rounds };
  }
  private liveCheck(id: string) {
    const start = liveStart(id), now = this.now();
    if (start === null || start > now + periodMs || start < now - 86_400_000) fail(404, 'NOT_FOUND', '없는 경매 회차예요');
    return start!;
  }
  async liveRegister(id: string) {
    await delay();
    const start = this.liveCheck(id), v = this.liveView(start);
    if (v.status === 'soon') fail(409, 'LIVE_NOT_OPEN', `시작 ${C.live.preMin}분 전부터 신청할 수 있어요`);
    if (v.status === 'ended') fail(409, 'LIVE_ENDED', '이미 끝난 경매예요');
    const st = this.liveSt(id);
    let credited = 0;
    if (!st.registered) { st.registered = true; st.entries.push(this.now()); credited = this.credit(C.live.joinPoints, '실시간 경매 참가', `live:join:${id}`); }
    this.save();
    return { credited, round: this.liveView(start), points: this.s.points };
  }
  async liveBuy(id: string) {
    await delay();
    const start = this.liveCheck(id), now = this.now(), v = this.liveView(start);
    if (v.status === 'open' || v.status === 'soon') fail(409, 'LIVE_NOT_STARTED', '아직 시작 전이에요');
    if (v.winner) fail(409, 'LIVE_TAKEN', '다른 참가자가 먼저 낙찰했어요');
    if (v.status === 'ended') fail(409, 'LIVE_ENDED', '이미 끝난 경매예요');
    const st = this.liveSt(id);
    if (!st.registered) { st.registered = true; st.entries.push(now); this.credit(C.live.joinPoints, '실시간 경매 참가', `live:join:${id}`); }
    st.winner = { kind: 'USER', mine: true, price: v.price, at: now };
    const credited = this.credit(C.live.winPoints, '실시간 경매 낙찰', `live:win:${id}`);
    this.save();
    return { credited, round: this.liveView(start), points: this.s.points };
  }

  // ───────── 즐길거리·상식 퀴즈 (mock) ─────────
  private funToday() { const d = kstDay(this.now()); if (this.s.fun?.day !== d) this.s.fun = { day: d, done: {} }; return this.s.fun; }
  async fun() {
    await delay();
    const f = this.funToday(), one = (k: FunKind) => ({ done: !!f.done[k], prize: f.done[k]?.prize ?? null, credited: f.done[k]?.credited ?? 0 });
    const ids = this.todayStores(), p = C.fun.spin;
    return { roulette: { ...one('roulette'), segments: Array.from({ length: C.fun.rouletteSlots }, () => C.fun.roulette), stores: ids, slot: f.done.roulette?.slot ?? null }, gift: one('gift'), fortune: { ...one('fortune'), points: C.fun.fortune },
      jackpot: { spins: f.spins ?? 0, dailySpins: C.fun.dailySpins, stores: ids, pays: { three: p, two: p, none: p } } };
  }
  private todayStores() { const day = `${kstDay(this.now())}:${Math.floor(this.now() / 600_000)}`; return this.STORES.map((x) => x.id).sort((a, b) => crc32(`${day}:${a}`) - crc32(`${day}:${b}`) || (a < b ? -1 : 1)).slice(0, C.fun.rouletteSlots); }
  // ───── 까까 텃밭 (서버 Farm.php와 같은 규칙) ─────
  private farmState() { return (this.s.farm ??= { ...newFarm() }); }
  private farmView(extra: Partial<FarmView> = {}): FarmView {
    const f = this.farmState(), d = kstDay(this.now());
    const prefixes = this.s.ledger.filter((e) => e.amount > 0 && kstDay(Date.parse(e.at)) === d).map((e) => e.id.split(':')[0]!);
    const given = f.actDay === d ? f.actGiven ?? 0 : 0;
    return { crop: f.crop, grow: f.grow, drops: f.drops, lastDay: f.lastDay, streak: f.streak, harvests: f.harvests, activityReady: Math.max(0, activityDrops(prefixes) - given), activityToday: given, ...extra };
  }
  private farmDo<T extends Partial<FarmView>>(fn: (f: FarmState & { actDay?: string; actGiven?: number }) => [FarmState & { actDay?: string; actGiven?: number }, T]): FarmView {
    try { const [n, extra] = fn(this.farmState()); this.s.farm = n; this.save(); return this.farmView(extra); }
    catch (e) { if (e instanceof Error && !(e as { status?: number }).status) fail(409, 'FARM', e.message); throw e; }
  }
  async farm() { await delay(); return this.farmView(); }
  async farmPlant(crop: NonNullable<FarmView['crop']>) { await delay(); return this.farmDo((f) => [{ ...f, ...plant(f, crop) }, {}]); }
  async farmDaily() {
    await delay();
    return this.farmDo((f) => { const r = claimDaily(f, kstDay(this.now())); if (!r.got) throw new Error('오늘 물방울은 이미 받았어요'); return [{ ...f, ...r.state }, { got: r.got }]; });
  }
  async farmActivity() {
    await delay();
    const ready = this.farmView().activityReady, d = kstDay(this.now());
    if (!ready) fail(409, 'NOTHING_TO_CLAIM', '새로 받을 활동 물방울이 없어요. 퀴즈·영상·출석을 해 보세요');
    return this.farmDo((f) => [{ ...f, drops: f.drops + ready, actDay: d, actGiven: (f.actDay === d ? f.actGiven ?? 0 : 0) + ready }, { got: ready }]);
  }
  async farmWater(count: number) { await delay(); return this.farmDo((f) => { const n = water(f, count); return [{ ...f, ...n }, { used: f.drops - n.drops }]; }); }
  async farmHarvest() {
    await delay();
    return this.farmDo((f) => {
      const r = farmHarvest(f), name = CROPS.find((c) => c.id === f.crop)!.name;
      const credited = this.credit(r.points, `텃밭 수확: ${name}`, `farm:${r.state.harvests}`);
      return [{ ...f, ...r.state }, { points: r.points, credited, balance: this.s.points }];
    });
  }

  // ───── 매일 포인트 (서버 Raffle.php와 같은 규칙) ─────
  private static raffleWeek(ms: number) { // 일요일 21시 KST에 다음 주로
    const d = new Date(ms + 12 * 3600_000); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
    const y = d.getUTCFullYear(), w = 1 + Math.round((d.getTime() - Date.UTC(y, 0, 4)) / 86400_000 / 7 - 3 / 7 + ((new Date(Date.UTC(y, 0, 4)).getUTCDay() + 6) % 7) / 7);
    return `${y}-W${String(w).padStart(2, '0')}`;
  }
  private raffleView(): RaffleView {
    const r = (this.s.raffle ??= { days: [] }), now = this.now(), week = MockApi.raffleWeek(now);
    return { tickets: r.days.filter((d) => MockApi.raffleWeek(Date.parse(`${d}T03:00:00Z`)) === week).length, cap: 7, dayPoints: 100, claimedToday: r.days.includes(kstDay(now)) };
  }
  async raffle() { await delay(); return this.raffleView(); }
  async raffleClaim() {
    await delay();
    const v = this.raffleView(), d = kstDay(this.now());
    if (v.claimedToday) fail(409, 'ALREADY_CLAIMED', '오늘은 이미 받았어요');
    this.s.raffle!.days.push(d); const credited = this.credit(v.dayPoints, '매일 포인트', `raffle:${d}`); this.save();
    return { ...this.raffleView(), credited };
  }

  // ───── v9 작은 기능 (서버 Extras.php 와 같은 규칙, 랭킹 이웃은 가상) ─────
  private ex() { return (this.s.extras ??= { claims: [], stamps: {} }); }
  private once(id: string) { const x = this.ex(); if (x.claims.includes(id)) return false; x.claims.push(id); x.claims = x.claims.slice(-200); return true; }
  private pts(credited: number): PointsResult { this.save(); return { credited, balance: this.s.points }; }
  async missions(): Promise<MissionsView> {
    await delay();
    const day = kstDay(this.now()), done = new Set(this.s.ledger.filter((e) => e.amount > 0 && kstDay(Date.parse(e.at)) === day).map((e) => e.id.split(':')[0]!));
    return { day, bonus: MISSION_BONUS, claimed: this.ex().claims.includes(`daily3:${day}`), missions: pickMissions(day).map((id) => ({ id, name: MISSIONS[id]![0], href: MISSIONS[id]![1], done: done.has(id) })) };
  }
  async missionsClaim() {
    const v = await this.missions();
    if (v.missions.some((m) => !m.done)) fail(409, 'NOT_DONE', '미션 3개를 모두 마치면 받을 수 있어요');
    if (!this.once(`daily3:${v.day}`)) fail(409, 'ALREADY_CLAIMED', '오늘 미션 보너스는 이미 받았어요');
    return this.pts(this.credit(MISSION_BONUS, '오늘의 미션 3개 완료', `mission3:${v.day}`));
  }
  async ranking(period: 'day' | 'week' | 'month' = 'week'): Promise<RankingView> {
    await delay();
    const today = kstDay(this.now()), week = period === 'day' ? today : period === 'month' ? today.slice(0, 8) + '01' : mondayOf(today), mine = this.s.ledger.filter((e) => e.amount > 0 && kstDay(Date.parse(e.at)) >= week && !/^(admin|merge|rankbonus):/.test(e.id)).reduce((a, e) => a + e.amount, 0);
    const others = Array.from({ length: 14 }, (_, i) => ({ id: `${week}-${i}`, points: Math.round(((i * 7919 + week.length * 31) % 97 + 3) * 137 / 10) * 10 }));
    const all = [...others.map((o) => ({ name: maskName(o.id), points: o.points, me: false })), { name: '나', points: mine, me: true }].sort((a, b) => b.points - a.points);
    const rank = mine > 0 ? all.findIndex((x) => x.me) + 1 : null;
    return { period, week, top: all.slice(0, 10).map((x, i) => ({ rank: i + 1, ...x })), me: { name: '나', points: mine, rank } };
  }
  async invite(): Promise<InviteView> {
    await delay();
    const x = this.ex(); x.invite ??= Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join(''); this.save();
    return { code: x.invite, invited: x.invited ?? 0, max: INVITE_MAX, points: INVITE_POINTS, redeemed: x.claims.includes('invited') };
  }
  async inviteRedeem(code: string) {
    await delay();
    if (!validCode(code)) fail(422, 'BAD_CODE', '초대 코드 8자리를 확인해 주세요');
    fail(409, 'LINK_FIRST', '까까바 앱 회원으로 연결한 뒤에 초대 코드를 넣을 수 있어요');
    return this.pts(0);
  }
  async stamps(): Promise<StampsView> {
    await delay();
    const x = this.ex();
    return { goal: STAMP_GOAL, points: STAMP_POINTS, stampedToday: x.claims.includes(`stamp:${kstDay(this.now())}`), stores: Object.entries(x.stamps).map(([storeId, v]) => ({ storeId, ...v })), shops: await this.shopStamps() };
  }
  /** 쇼핑몰 가게 도장 (서버 ShopStamps.php와 같은 규칙: 끝난 주문만, 가게마다 하루 1개, 1,000원부터) */
  private async shopStamps(): Promise<ShopStampCard[]> {
    const days = new Map<string, { name: string; days: Set<string> }>();
    for (const o of (await import('../mall/mock.ts')).mallOrders()) if (['picked', 'delivered'].includes(o.status) && o.total >= 1000) {
      const v = days.get(o.shopId) ?? { name: o.storeName, days: new Set<string>() }; v.days.add(kstDay(Date.parse(o.createdAt))); days.set(o.shopId, v);
    }
    return [...days].map(([shopId, v]) => { const rewards = this.s.ledger.filter((e) => e.id.startsWith(`shopstamp:${shopId}:`)).length, left = Math.max(0, v.days.size - rewards * STAMP_GOAL); return { shopId, name: v.name, stamps: left % STAMP_GOAL, rewards, ready: Math.floor(left / STAMP_GOAL) }; });
  }
  private async shopStampClaim(id: string) {
    await delay(); const c = (await this.shopStamps()).find((x) => x.shopId === id) ?? fail(404, 'NOT_FOUND', '이 가게에서 끝난 주문이 없어요');
    if (!c.ready) fail(409, 'NOT_DONE', '도장 10개를 모으면 받을 수 있어요');
    return this.pts(this.credit(STAMP_POINTS, '가게 도장 10개', `shopstamp:${id}:${c.rewards + 1}`));
  }
  async stamp(storeId: string): Promise<StampResult> {
    await delay();
    if (!this.STORES.some((st) => st.id === storeId)) fail(404, 'NOT_FOUND', '없는 매장이에요');
    if (!this.once(`stamp:${kstDay(this.now())}`)) fail(409, 'ALREADY_STAMPED', '스탬프는 하루에 1개만 찍을 수 있어요');
    const x = this.ex(), v = (x.stamps[storeId] ??= { stamps: 0, rewards: 0 });
    let credited = 0;
    v.stamps++;
    if (v.stamps >= STAMP_GOAL) { v.stamps = 0; v.rewards++; credited = this.credit(STAMP_POINTS, '단골 스탬프 10개', `stamp:${storeId}:${v.rewards}`); }
    return { storeId, ...v, ...this.pts(credited) };
  }
  async lottoDraws() { await delay(); let i = 0; return { source: '개발용 예시 (실제 당첨 번호 아님)', count: 120, draws: sampleRows(120, (n) => crc32(`lotto${i++}`) % n), sample: true }; }
  async healthClaim(done: number) {
    await delay();
    if (!Number.isInteger(done) || done < HEALTH_MIN) fail(409, 'NOT_DONE', '건강 체크를 3개 이상 하면 받을 수 있어요');
    const day = kstDay(this.now());
    if (!this.once(`health:${day}`)) fail(409, 'ALREADY_CLAIMED', '오늘 건강 미션 보상은 이미 받았어요');
    return this.pts(this.credit(HEALTH_POINTS, '건강 미션', `health:${day}`));
  }

  async jackpot(): Promise<JackpotResult> {
    await delay();
    const f = this.funToday(), prize = C.fun.spin, dailySpins = C.fun.dailySpins, n = this.todayStores().length;
    const spin = (f.spins ?? 0) + 1;
    if (spin > dailySpins) fail(409, 'ALREADY_CLAIMED', '오늘 상품 맞추기는 다 했어요. 내일 다시 할 수 있어요');
    f.spins = spin;
    const reels = [0, 1, 2].map(() => Math.floor(Math.random() * n));
    const cnt: Record<number, number> = {}; for (const r of reels) cnt[r] = (cnt[r] ?? 0) + 1;
    const match = Math.max(...Object.values(cnt));
    const credited = this.credit(prize, '상품 맞추기', `jackpot:${f.day}:${spin}`); this.save();
    return { reels, match, prize, credited, spins: spin, dailySpins, points: this.s.points, limited: credited < prize };
  }
  async funPlay(kind: FunKind) {
    await delay();
    const f = this.funToday();
    if (f.done[kind]) fail(409, 'ALREADY_CLAIMED', '오늘은 이미 했어요. 내일 다시 할 수 있어요');
    const prize = C.fun[kind], slot = kind === 'roulette' ? Math.floor(Math.random() * C.fun.rouletteSlots) : null;
    const names = { roulette: '오늘의 룰렛', gift: '깜짝 선물 상자', fortune: '오늘의 운세 확인' };
    const credited = this.credit(prize, names[kind], `${kind}:${f.day}`);
    f.done[kind] = { prize, slot, credited }; this.save();
    return { prize, slot, credited, points: this.s.points, limited: credited < prize };
  }
  private bank: Promise<{ categories: { id: string; name: string; icon: string }[]; questions: string[][] }> | null = null;
  private loadBank() { return (this.bank ??= import('../../../../data/quiz-sample.json').then((m) => m.default as never)); }
  private triv() { const d = kstDay(this.now()); const t = (this.s.trivia ??= { day: d, runs: 0, stats: {}, cur: null }); if (t.day !== d) { t.day = d; t.runs = 0; } return t; }
  async triviaBank() {
    await delay();
    const b = await this.loadBank(), t = this.triv(), Q = C.quizBank;
    return { categories: b.categories.map((c) => ({ ...c, count: b.questions.filter((q) => q[0] === c.id).length, my: t.stats[c.id] ?? { answered: 0, correct: 0, best: 0 } })),
      questionsPerRun: Q.questions, pointsPerCorrect: Q.pointsPerCorrect, todayRuns: t.runs, dailyRuns: Q.dailyRuns };
  }
  async triviaStart(category: string): Promise<TriviaRun> {
    await delay();
    const b = await this.loadBank(), cat = b.categories.find((c) => c.id === category);
    if (!cat) fail(422, 'BAD_CATEGORY', '없는 분야예요');
    const pool = b.questions.filter((q) => q[0] === category).sort(() => Math.random() - 0.5).slice(0, C.quizBank.questions);
    const t = this.triv(); t.runs++;
    const ans: number[] = [];
    const questions = pool.map((q, n) => {
      const order = [0, 1, 2, 3].sort(() => Math.random() - 0.5);
      ans.push(order.indexOf(0));
      return { n, q: q[1]!, choices: order.map((k) => q[2 + k]!), ...(q[6] ? { media: q[6] as string } : {}) };
    });
    t.cur = { id: rid(), cat: category, ans, picks: ans.map(() => null), earned: 0 }; this.save();
    return { id: t.cur.id, category: cat!, questions, rewarded: t.runs <= C.quizBank.dailyRuns, pointsPerCorrect: C.quizBank.pointsPerCorrect };
  }
  async triviaAnswer(runId: string, n: number, choice: number): Promise<TriviaAnswer> {
    await delay();
    const t = this.triv(), r = t.cur;
    if (!r || r.id !== runId) return fail(404, 'NOT_FOUND', '없는 퀴즈예요');
    if (r.picks[n] !== null && r.picks[n] !== undefined) fail(409, 'ALREADY_ANSWERED', '이미 답한 문제예요');
    r.picks[n] = choice;
    const ok = r.ans[n] === choice;
    const credited = ok && t.runs <= C.quizBank.dailyRuns ? this.credit(C.quizBank.pointsPerCorrect, '상식 퀴즈 정답', `quiz:${runId}:${n}`) : 0;
    r.earned += credited;
    const answered = r.picks.filter((p) => p !== null).length, score = r.picks.filter((p, i) => p === r.ans[i]).length, done = answered >= r.ans.length;
    let result: TriviaAnswer['result'] = null;
    if (done) {
      const st = (t.stats[r.cat] ??= { answered: 0, correct: 0, best: 0 });
      st.answered += answered; st.correct += score; st.best = Math.max(st.best, score);
      result = { score, total: r.ans.length, earned: r.earned, category: { ...st } };
    }
    this.save();
    return { correct: ok, answer: r.ans[n]!, credited, answered, score, done, result };
  }

  async badges(): Promise<{ stats: BadgeStats }> {
    await delay();
    const st = Object.values(this.triv().stats), led = this.s.ledger;
    const cnt = (re: RegExp) => led.filter((e) => re.test(e.id)).length;
    return { stats: {
      attendance: cnt(/^attendance:/), quizAnswered: st.reduce((a, x) => a + x.answered, 0), quizCorrect: st.reduce((a, x) => a + x.correct, 0),
      quizCategories: st.filter((x) => x.answered > 0).length, quizPerfect: 0,
      auctionWins: Object.values(this.s.rounds).filter((r) => r.status === 'WON').length,
      liveEntries: Object.keys(this.s.live ?? {}).length, liveWins: 0, videos: cnt(/^video:done:/), miniGames: cnt(/^mini:/),
      orders: (await import('../mall/mock.ts')).mallOrders().filter((o) => ['picked', 'delivered'].includes(o.status)).length, shops: (await this.shopStamps()).length, stampCards: cnt(/^(stamp|shopstamp):/), streak: cnt(/^attendance:/),
      posts: 24, comments: 61, photoPosts: 7, longPosts: 2, boardDays: 12,
    } };
  }
  async triviaReport(runId: string, n: number, _reason: TriviaReportReason) {
    await delay();
    const t = this.triv(), r = t.cur;
    if (!r || r.id !== runId) return fail(404, 'NOT_FOUND', '없는 퀴즈예요');
    if (r.picks[n] === null || r.picks[n] === undefined) fail(409, 'NOT_ANSWERED', '답을 고른 뒤에 신고할 수 있어요');
    const key = `${runId}:${n}`, rep = (this.s.reports ??= []);
    const duplicate = rep.includes(key); if (!duplicate) { rep.push(key); this.save(); }
    return { ok: true as const, duplicate };
  }
  async features() { return { mallrich: true, photoblocks: true, boardrank: true, goals: localStorage.getItem('kkb-goals-preview') === '1', auction2: import.meta.env?.VITE_AUCTION2_DEMO === '1', shopstamps: true, shopmall: true, goodsshop: true, talkgift: true, envelope: true, emoticon: true, donate: true, apppoints: true, deals: true, activity: true, adpoints: true }; }
  auction2Rooms = () => this.raw<import('./types.ts').Auction2Rooms>('GET', '/v1/auction2/rooms');
  auction2Bid = (id: string, amount: number) => this.raw<import('./types.ts').Auction2Room>('POST', `/v1/auction2/${id}/bid`, { amount });
  /** mock: 미리보기용 예시 공지 (실제는 관리자 > 한 줄 공지에서 씀) */
  /** mock: 예시 공연·행사 (날짜는 오늘 기준). 실제는 서버가 KOPIS·TourAPI에서 가져와 캐시 */
  async events(q: EventsQuery = {}) {
    await delay();
    const today = kstDate();
    const all: EventItem[] = eventSample.items.map((e, i) => {
      const start = addDays(today, e.s);
      return { id: `sample:${i}`, src: 'sample', kind: e.kind as EventItem['kind'], title: e.title, place: e.place, region: e.region, genre: e.genre, start, end: addDays(start, Math.max(0, e.d - 1)), href: null };
    });
    const items = filterEvents(all, q, today);
    return { on: true, sample: true, updatedAt: new Date().toISOString(), total: items.length, items: items.slice(0, 60), regions: REGIONS, credits: [] };
  }
  async news() {
    return { on: true, speed: 'normal' as const, items: [
      { title: '오늘 21시 실시간 경매 특별 회차가 열려요', href: '#/live', source: '', urgent: true },
      { title: '7일 연속 출석하면 400P 보너스', href: '#/', source: '', urgent: false },
      { title: '[예시] 관리자 화면에서 공지를 쓰면 여기에 흘러요', href: null, source: '', urgent: false },
    ] };
  }
  async ads() { await delay(); return adData.ads.map((a) => ({ ...a })) as Ad[]; }
  async adPointsInfo(): Promise<AdPointsInfo> { await delay(); return { company: '패스파인더랩스', pointWon: 1, dailyPrice: 10000, minOrder: 10000, maxOrder: 5000000, maxDays: 90, bank: null, contact: null }; }
  async coupons() { await delay(); return (this.s.coupons2 ?? []).map((c) => ({ ...c })); }
  /** mock: 토큰 확인 없이 지금 계정을 채팅 계정에 연결한 것으로 본다 */
  async matrixLogin(accessToken: string) {
    await delay();
    if (!accessToken || accessToken.length > 512) throw new ApiFailure({ code: 'INVALID_TOKEN', message: '채팅 로그인 정보가 올바르지 않아요', status: 422 });
    return { matrixUserId: '@mock:talk.test', points: this.s.points ?? 0, mergedPoints: 0, isNew: false };
  }
  /** mock: 코드만 보여 준다 (실제 연결은 까까바 서버가 /v1/link/claim 호출) */
  async linkCode() {
    await delay();
    const abc = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', b = new Uint32Array(8); crypto.getRandomValues(b);
    const c = [...b].map((x) => abc[x % abc.length]).join('');
    const expiresAt = this.now() + 600_000;
    this.s.link = { code: `${c.slice(0, 4)}-${c.slice(4)}`, expiresAt }; this.save();
    return { linked: false, code: this.s.link.code, expiresAt: new Date(expiresAt).toISOString() };
  }

  // ───────── 게임 ─────────
  /** 오늘(KST)의 경매 6개: 날짜로 섞어 고르고, 고가(100만원 이상) 상품을 1개 이상 넣는다 */
  async auctions() {
    await delay();
    const day = kstDay(this.now());
    const seed = (id: string) => [...(day + id)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);
    const list = AUCTIONS.slice().sort((a, b) => seed(a.id) - seed(b.id)).slice(0, C.game2.dailyAuctions);
    if (!list.some((a) => Number(a.startPrice) >= 1_000_000)) list[list.length - 1] = AUCTIONS.find((a) => Number(a.startPrice) >= 1_000_000)!;
    return list.map((a) => this.decorate(a));
  }
  async auction(id: string) {
    await delay();
    return this.decorate(AUCTIONS.find((a) => a.id === id) ?? fail(404, 'NOT_FOUND', '없는 경매 상품입니다'));
  }
  /** mock에는 이 기기 회원 한 명뿐: 참여자 수는 내 라운드 기록으로만 센다 (가상 경쟁자 없음) */
  private decorate(a: Auction): Auction {
    const mine = Object.values(this.s.rounds).filter((r) => r.auctionId === a.id);
    const today = mine.some((r) => kstDay(r.startedAt ?? 0) === kstDay(this.now()));
    return { ...a, participants: mine.length ? 1 : 0, todayParticipants: today ? 1 : 0 };
  }
  async gameConfig() { await delay(); return { cooldownSec: C.game.cooldownSec, timeCutCooldownSec: C.game.timeCutCooldownSec, extendPermille: C.game.extendPermille, itemCost: { ...C.game.itemCost }, capPermille: C.game.capPermille, minBidPermille: C.game.minBidPermille }; }
  async activeRound() {
    await delay();
    const id = this.s.activeRoundId;
    return id && this.s.rounds[id]?.status === 'ACTIVE' ? this.view(this.s.rounds[id]!) : null;
  }
  async getRound(id: string) { await delay(); return this.view(this.mustRound(id)); }

  private mustRound(id: string) { return this.s.rounds[id] ?? fail(404, 'NOT_FOUND', '라운드를 찾을 수 없어요'); }
  private toEngine(r: StoredRound): Round {
    return { startPrice: BigInt(r.P), bidPrice: BigInt(r.B), currentPrice: BigInt(r.C), tolerance: BigInt(r.T), status: r.status, requestCount: r.requestCount, rateCap: r.items.cap ? C.game.capPermille : undefined, shield: !!r.shield };
  }
  private fromEngine(r: StoredRound, e: Round) { r.C = e.currentPrice.toString(); r.T = e.tolerance.toString(); r.status = e.status; r.requestCount = e.requestCount; r.shield = !!e.shield; }
  private view(r: StoredRound): RoundView {
    const a = AUCTIONS.find((x) => x.id === r.auctionId)!;
    return {
      id: r.id, auctionId: r.auctionId, startPrice: r.P, bidPrice: r.B, currentPrice: r.C, tolerance: r.T,
      status: r.status, requestCount: r.requestCount, nextRequestAt: new Date(r.nextRequestAt).toISOString(),
      cooldownSec: r.items.timeCut ? C.game.timeCutCooldownSec : C.game.cooldownSec,
      items: Object.assign({ timeCut: false, extend: false, auto: false, cap: false, shield: false }, r.items), shieldArmed: !!r.shield, events: r.events.slice(-30),
      purchasePrice: r.status === 'WON' ? ((BigInt(r.P) * BigInt(a.purchaseRatePermille)) / 1000n).toString() : null,
    };
  }

  async createRound(auctionId: string, bidPrice: string) {
    await delay();
    const a = AUCTIONS.find((x) => x.id === auctionId) ?? fail(404, 'NOT_FOUND', '없는 경매 상품입니다');
    if (!/^\d{1,12}$/.test(bidPrice)) fail(422, 'INVALID_BID', '입찰가는 숫자로 입력하세요');
    const P = BigInt(a.startPrice), B = BigInt(bidPrice);
    if (B <= 0n || B >= P) fail(422, 'INVALID_BID', '입찰가는 0원보다 크고 시작가보다 작아야 해요');
    if (B < (P * BigInt(C.game.minBidPermille)) / 1000n) fail(422, 'BID_TOO_LOW', `입찰가는 시작가의 ${C.game.minBidPermille / 10}% 이상이어야 해요`);
    const cur = this.s.activeRoundId ? this.s.rounds[this.s.activeRoundId] : undefined;
    if (cur?.status === 'ACTIVE') fail(409, 'ACTIVE_ROUND_EXISTS', '진행 중인 라운드를 먼저 끝내세요');
    const r: StoredRound = {
      id: rid(), auctionId, P: a.startPrice, B: bidPrice, C: a.startPrice, T: '0', status: 'ACTIVE', requestCount: 0,
      nextRequestAt: this.now(), items: { timeCut: false, extend: false, auto: false, cap: false, shield: false }, events: [], holds: [], rewarded: false, startedAt: this.now(),
    };
    this.s.rounds[r.id] = r;
    this.s.activeRoundId = r.id;
    this.save();
    return this.view(r);
  }

  /** 실제 서버 순서: 행 잠금 → 쿨다운 → 엔진 → round_events → 라운드 갱신 (ADR 0004). */
  private doDiscount(r: StoredRound, auto: boolean) {
    if (r.status !== 'ACTIVE') fail(409, 'ROUND_FINISHED', '이미 끝난 라운드예요');
    const now = this.now();
    if (now < r.nextRequestAt) fail(429, 'COOLDOWN', '조금만 기다려 주세요', r.nextRequestAt - now);
    const res = applyDiscount(this.toEngine(r), this.pick);
    this.fromEngine(r, res.round);
    r.events.push({ seq: r.requestCount, ratePermille: res.ratePermille, decrease: res.decrease.toString(), after: r.C, at: new Date(now).toISOString(), auto, shielded: res.shielded });
    r.nextRequestAt = now + (r.items.timeCut ? C.game.timeCutCooldownSec : C.game.cooldownSec) * 1000;
    this.finishIfDone(r);
  }

  private finishIfDone(r: StoredRound) {
    if (r.status === 'ACTIVE') return;
    // 아이템 할인권: 승패와 관계없이 settle (A-25)
    for (const h of r.holds) delete this.s.couponHolds[h];
    this.s.coupons -= r.holds.length;
    r.holds = [];
    if (r.status === 'WON' && !r.rewarded) {
      const d = this.rollDay();
      // 게임 보상은 '완료 미션'에만, 하루 한도 (명세 3장: 무한 반복 악용 방지)
      if (this.s.game.wins < C.game.dailyWinRewardLimit) {
        this.s.game.wins += 1;
        this.credit(C.game.winReward, '경매 게임 낙찰 미션', `game:${d}:${this.s.game.wins}`);
      }
      r.rewarded = true;
    }
  }

  async discount(roundId: string) {
    await delay();
    const r = this.mustRound(roundId);
    this.doDiscount(r, false);
    this.save();
    return this.view(r);
  }

  async boost(roundId: string, item: ItemKind | 'restart', expectedPoints?: number) {
    await delay();
    // 포인트 아이템은 실제 서버에만 있다. 여기서는 아무것도 빼지 않고 거절
    if (expectedPoints !== undefined || item === 'restart') return fail(501, 'UNSUPPORTED', '아직 준비 중인 아이템이에요');
    const r = this.mustRound(roundId);
    if (r.status !== 'ACTIVE') fail(409, 'ROUND_FINISHED', '이미 끝난 라운드예요');
    if (!(item in C.game.itemCost)) fail(422, 'UNKNOWN_ITEM', '없는 아이템이에요');
    if (r.items[item]) fail(409, 'ITEM_USED', '이 아이템은 이번 라운드에서 이미 썼어요');
    const cost = C.game.itemCost[item];
    if (this.snapshot().coupons < cost) fail(422, 'INSUFFICIENT_COUPONS', '할인권이 부족해요');
    const holdId = rid(); // 까까바 hold (mock)
    this.s.couponHolds[holdId] = cost;
    r.holds.push(holdId);
    r.items[item] = true;
    if (item === 'timeCut') r.nextRequestAt = Math.min(r.nextRequestAt, r.events.length ? Date.parse(r.events.at(-1)!.at) + C.game.timeCutCooldownSec * 1000 : this.now());
    if (item === 'extend') this.fromEngine(r, applyTolerance(this.toEngine(r), C.game.extendPermille));
    if (item === 'shield') r.shield = true; // 엔진에는 toEngine에서 rateCap·shield로 전달
    this.finishIfDone(r);
    this.save();
    return this.view(r);
  }

  /** '자동' 아이템: 서버 작업자가 쿨다운마다 요청 (mock에서는 페이지가 열려 있는 동안만). */
  private autoTick() {
    let changed = false;
    for (const r of Object.values(this.s.rounds)) {
      if (r.status === 'ACTIVE' && r.items.auto && this.now() >= r.nextRequestAt) {
        this.doDiscount(r, true);
        changed = true;
      }
    }
    if (changed) { this.save(); window.dispatchEvent(new CustomEvent('mock:round-updated')); }
  }

  // ───────── 영상 ─────────
  async videoFeed() {
    await delay();
    // 미시청(인정 구간이 영상 길이보다 짧은) 영상 우선
    const done = (v: VideoItem) => this.s.ledger.some((e) => e.id === `video:done:${v.id}`);
    return [...VIDEOS].map((v) => ({ ...v, rewarded: done(v) })).sort((a, b) => Number(a.rewarded) - Number(b.rewarded));
  }

  async startVideo(videoId: string): Promise<VideoSession> {
    await delay();
    const v = VIDEOS.find((x) => x.id === videoId) ?? fail(404, 'NOT_FOUND', '없는 영상이에요');
    // 단일 활성 세션 lease: 새 세션이 시작되면 이전 세션은 끝난 것으로 처리
    for (const s of this.sessions.values()) s.ended = true;
    const s: Session = { id: rid(), videoId: v.id, token: rid(), lastSeq: 0, lastAt: this.now(), lastPos: 0, lastState: 'paused', ended: false };
    this.sessions.set(s.id, s);
    return { id: s.id, videoId: v.id, token: s.token, creditedMs: covered(this.s.video.perVideo[v.id]?.intervals ?? []) };
  }

  async heartbeat(sessionId: string, input: HeartbeatInput): Promise<HeartbeatResult> {
    const s = this.sessions.get(sessionId) ?? fail(404, 'NOT_FOUND', '세션이 없어요');
    if (s.ended) fail(409, 'SESSION_ENDED', '다른 화면에서 재생 중이에요');
    if (!Number.isInteger(input.seq) || input.seq <= s.lastSeq) return this.videoResult(0, s.videoId); // 재전송·순번 역전: 적립 없음
    this.rollDay();
    const now = this.now();
    const v = VIDEOS.find((x) => x.id === s.videoId)!;
    const pos = Math.max(0, Math.min(v.durationMs, Math.floor(input.positionMs)));
    let gained = 0;
    // 이전·현재 모두 playing이고, 위치 증가가 서버 경과시간과 맞을 때만 그 구간을 인정
    if (s.lastState === 'playing' && (input.state === 'playing' || input.state === 'ended')) {
      const dPos = pos - s.lastPos, dT = now - s.lastAt;
      if (dPos > 0 && dPos <= dT + C.video.toleranceMs) {
        const vs = (this.s.video.perVideo[v.id] ??= { intervals: [] });
        gained = addInterval(vs.intervals, s.lastPos, pos);
      }
    }
    s.lastSeq = input.seq; s.lastAt = now; s.lastPos = pos; s.lastState = input.state;
    const credited = gained > 0 ? this.complete(v) : 0;
    this.save();
    return this.videoResult(credited, v.id);
  }

  async endVideo(sessionId: string, positionMs: number) {
    const s = this.sessions.get(sessionId);
    if (!s || s.ended) return this.videoResult(0);
    const r = await this.heartbeat(sessionId, { seq: s.lastSeq + 1, state: 'ended', positionMs });
    s.ended = true;
    return r;
  }

  /** 90% 넘게 본 영상마다 한 번만 적립 (광고 영상은 더 많이), 하루 10편 */
  private complete(v: VideoItem) {
    const key = `video:done:${v.id}`;
    if (this.s.ledger.some((e) => e.id === key)) return 0;
    if (covered(this.s.video.perVideo[v.id]?.intervals ?? []) * 1000 < v.durationMs * C.video.completePermille) return 0;
    if (this.s.video.done >= C.video.dailyLimit) return 0;
    const got = this.credit(v.ad ? C.video.adPoints : C.video.points, `${v.ad ? '광고 영상' : '영상'} 시청: ${v.title}`, key);
    if (got > 0) this.s.video.done += 1;
    return got;
  }
  private videoResult(credited: number, videoId?: string): HeartbeatResult {
    const snap = this.snapshot();
    return { credited, summary: snap.video, points: snap.points, limitReached: snap.video.todayVideos >= snap.video.dailyLimit, rewarded: !!videoId && this.s.ledger.some((e) => e.id === `video:done:${videoId}`) };
  }

  // ── 동네 매장 미니게임 (서버 판정 흉내: 배치·출현표는 mock 서버 쪽에만 있음) ──
  private miniDay() {
    const d = this.rollDay();
    if (!this.s.mini || this.s.mini.day !== d) this.s.mini = { day: d, memory: 0, shoot: 0, quiz: 0 };
    return this.s.mini;
  }
  private payMini(kind: 'memory' | 'shoot', points: number, reason: string, id: string): [number, boolean] {
    const m = this.miniDay();
    if (m[kind] >= C.mini.dailyRewardLimit) return [0, true];
    m[kind]++;
    const got = this.credit(points, reason, `mini:${id}`);
    this.save();
    return [got, got === 0];
  }
  /** 동네 매장 + 직접 등록한 매장(상품 4개 이상) */
  private get STORES(): StoreCatalog['stores'] {
    const own = (this.s.myStores ?? []).filter((m) => m.status === 'APPROVED' && m.items.length >= C.stores.minItemsForGames)
      .map((m) => ({ id: m.id, name: m.name, type: m.type, hue: m.hue, intro: m.intro, registered: true, items: m.items.map((i) => ({ ...i })) }));
    return [...BASE_STORES, ...own];
  }
  private get ITEMS() { return toItems(this.STORES); }
  async stores(): Promise<StoreCatalog> { await delay(); return { notice: catalog.notice, stores: this.STORES }; }
  async miniStatus(): Promise<MiniStatus> {
    await delay();
    const m = this.miniDay();
    return {
      memory: { rewardedToday: m.memory, dailyLimit: C.mini.dailyRewardLimit, rewards: { ...C.mini.memory.pairs } },
      quiz: { rewardedToday: m.quiz ?? 0, dailyLimit: C.mini.quiz.dailyRewardLimit, reward: C.mini.quiz.reward, questions: C.mini.quiz.questions, passScore: C.mini.quiz.passScore },
      easy: C.mini.easy.kinds.map((kind) => ({ kind, name: EASY_NAMES[kind], rewardedToday: m[kind] ?? 0, dailyLimit: C.mini.easy.dailyRewardLimit, reward: C.mini.easy.reward })),
      shoot: { rewardedToday: m.shoot, dailyLimit: C.mini.dailyRewardLimit, tiers: C.mini.shoot.tiers.map(([hits, points]) => ({ hits, points })) },
    };
  }
  async memoryStart(storeId: string | null, pairs: number): Promise<MemoryGame> {
    await delay();
    if (!(pairs in C.mini.memory.pairs)) fail(422, 'INVALID_PAIRS', '카드 수를 다시 골라 주세요');
    if (storeId !== null && !this.STORES.some((s) => s.id === storeId)) fail(422, 'INVALID_STORE', '매장을 다시 골라 주세요');
    const g: MemorySession = { id: rid(), pairs, layout: memoryLayout(this.STORES, storeId, pairs), matched: new Set(), open: null, flips: 0, startedAt: this.now(), done: false };
    this.memory.clear(); this.memory.set(g.id, g);
    return { id: g.id, pairs, cards: g.layout.length, storeId, timeLimitMs: C.mini.memory.timeLimitMs, startedAt: new Date(g.startedAt).toISOString() };
  }
  async memoryFlip(gameId: string, index: number): Promise<FlipResult> {
    await new Promise((r) => setTimeout(r, 40));
    const g = this.memory.get(gameId) ?? fail(404, 'NOT_FOUND', '게임을 찾을 수 없어요');
    if (g.done) fail(409, 'SESSION_CLOSED', '이미 끝난 게임이에요');
    const now = this.now();
    if (now - g.startedAt > C.mini.memory.timeLimitMs) { g.done = true; fail(409, 'SESSION_EXPIRED', '시간이 지나 게임이 끝났어요'); }
    if (!Number.isInteger(index) || index < 0 || index >= g.layout.length) fail(422, 'INVALID_CARD', '없는 카드예요');
    if (g.matched.has(index) || g.open === index) fail(409, 'CARD_OPEN', '이미 열린 카드예요');
    g.flips++;
    const items = this.ITEMS;
    const card = { index, item: items.get(g.layout[index]!)! };
    let result: FlipResult['result'] = 'first', other: FlipResult['other'] = null;
    if (g.open === null) g.open = index;
    else {
      const o = g.open; g.open = null;
      other = { index: o, item: items.get(g.layout[o]!)! };
      if (g.layout[o] === g.layout[index]) { g.matched.add(o).add(index); result = 'match'; } else result = 'miss';
    }
    const done = g.matched.size === g.layout.length;
    let reward = 0, limitReached = false;
    if (done) {
      g.done = true;
      if (now - g.startedAt >= g.pairs * C.mini.memory.minMsPerPair) [reward, limitReached] = this.payMini('memory', C.mini.memory.pairs[g.pairs]!, '카드 뒤집기 성공', g.id);
    }
    return { card, result, other, matchedPairs: g.matched.size / 2, flips: g.flips, done, reward, limitReached, elapsedMs: now - g.startedAt };
  }
  async quizStart(kind: QuizKind = 'quiz'): Promise<QuizGame> {
    await delay();
    const c = kind === 'quiz' ? C.mini.quiz : (C.mini.easy.kinds as readonly string[]).includes(kind) ? C.mini.easy : fail(422, 'INVALID_GAME', '없는 게임이에요');
    const pool = [...this.ITEMS.values()];
    const answers: number[] = [];
    const questions = Array.from({ length: c.questions }, () => { const [q, a] = makeQuestion(kind, pool); answers.push(a); return q; });
    const id = rid();
    this.quiz.clear(); this.quiz.set(id, { kind, answers, given: [], startedAt: this.now(), done: false });
    return { id, kind, questions, passScore: c.passScore, reward: c.reward, timeLimitMs: c.timeLimitMs, startedAt: new Date().toISOString() };
  }
  async quizAnswer(gameId: string, q: number, choice: number): Promise<QuizAnswer> {
    await delay();
    const g = this.quiz.get(gameId) ?? fail(404, 'NOT_FOUND', '게임을 찾을 수 없어요');
    const c = g.kind === 'quiz' ? C.mini.quiz : C.mini.easy;
    if (g.done) fail(409, 'SESSION_CLOSED', '이미 끝난 게임이에요');
    if (this.now() - g.startedAt > c.timeLimitMs) { g.done = true; fail(409, 'SESSION_EXPIRED', '시간이 지나 게임이 끝났어요'); }
    if (q !== g.given.length) fail(409, 'WRONG_ORDER', '문제를 순서대로 풀어 주세요');
    if (!Number.isInteger(choice) || choice < 0 || choice > 3) fail(422, 'INVALID_CHOICE', '보기를 다시 골라 주세요');
    g.given.push(choice);
    const score = g.given.filter((x, i) => x === g.answers[i]).length;
    const done = g.given.length === g.answers.length;
    let reward = 0, limitReached = false;
    if (done) {
      g.done = true;
      if (score >= c.passScore) {
        const m = this.miniDay();
        if ((m[g.kind] ?? 0) >= c.dailyRewardLimit) limitReached = true;
        else { m[g.kind] = (m[g.kind] ?? 0) + 1; reward = this.credit(c.reward, EASY_NAMES[g.kind], `mini:${gameId}`); limitReached = reward === 0; this.save(); }
      }
    }
    return { correct: choice === g.answers[q], answer: g.answers[q]!, score, done, reward, limitReached };
  }
  async shootStart(storeId: string, mode: ShootMode = 'rain'): Promise<ShootGame> {
    await delay();
    const store = this.STORES.find((s) => s.id === storeId) ?? fail(422, 'INVALID_STORE', '매장을 다시 골라 주세요');
    const c = C.mini.shoot;
    const g: ShootSession = { id: rid(), targets: shootSchedule(store, c.targets, c.durationMs, c.lifeMs, SHOOT_MODES.includes(mode) ? mode : 'rain'), startedAt: this.now(), done: false };
    this.shoot.clear(); this.shoot.set(g.id, g);
    return { id: g.id, storeId, durationMs: c.durationMs, targets: g.targets, startedAt: new Date(g.startedAt).toISOString(), mode };
  }
  async shootFinish(gameId: string, hits: ShootHit[]): Promise<ShootResult> {
    await delay();
    const g = this.shoot.get(gameId) ?? fail(404, 'NOT_FOUND', '게임을 찾을 수 없어요');
    if (g.done) fail(409, 'SESSION_CLOSED', '이미 끝난 게임이에요');
    if (!Array.isArray(hits) || hits.length > 500) fail(422, 'INVALID_HITS', '기록 형식이 올바르지 않아요');
    const c = C.mini.shoot, elapsed = this.now() - g.startedAt;
    if (elapsed < c.durationMs - 1000) fail(409, 'TOO_EARLY', '게임이 아직 끝나지 않았어요');
    g.done = true;
    const items = this.ITEMS;
    const valid = validHits(g.targets, hits, elapsed, c.minHitGapMs);
    const vs = new Set(valid), seen = new Set<number>();
    const ats = [...hits].sort((a, b) => a.at - b.at).filter((x) => { const tg = g.targets[x.t]; if (!tg || !vs.has(tg) || seen.has(x.t)) return false; seen.add(x.t); return true; }).map((x) => x.at);
    const cb = comboOf(ats, c);
    const points = tierPoints(valid.length, c.tiers) + cb.bonus;
    const [reward, limitReached] = points > 0 ? this.payMini('shoot', points, '상품 격파 슈팅', g.id) : [0, false];
    return { hits: valid.length, submitted: hits.length, totalWon: valid.reduce((a, t) => a + items.get(t.itemId)!.price, 0), points, comboBonus: cb.bonus, combos: cb.combos, reward, limitReached };
  }

}

const EASY_NAMES: Record<QuizKind, string> = { quiz: '가격 맞히기 퀴즈', hilo: '더 비싼 상품 고르기', cheapest: '최저가 찾기', whichstore: '어느 매장 상품?', budget: '예산 안에 장보기', flash: '순간 기억' };
