import { getAccessToken } from '../bridge.ts';
import { connectMatrixShop, MatrixShopSession, savedTalkSession } from './matrix-session.ts';
import { ApiFailure, newIdempotencyKey, type Ad, type Feature, type AdPointsInfo, type Api, type FunKind, type FunResult, type JackpotResult, type FunStatus, type FarmView, type RaffleView, type MissionsView, type PointsResult, type RankingView, type InviteView, type StampsView, type StampResult, type LottoDraws, type LiveOverview, type LiveResult, type TriviaAnswer, type TriviaBank, type TriviaRun, type TriviaReportReason, type BadgeStats, type ItemKind, type QuizKind } from './types.ts';

/**
 * 까까바 서버용 HTTP 구현. 계약(docs/openapi.yaml)을 까까바 서버가 구현한 뒤에만 쓴다.
 * - 토큰은 네이티브 앱 브리지에서 메모리로만 받는다 (URL·localStorage 저장 금지).
 * - 변경 요청은 Idempotency-Key를 붙이고, 네트워크 오류 재시도 때 같은 키를 쓴다.
 */
export class HttpApi implements Api {
  readonly mode = 'http' as const;
  private readonly base: string;
  private guestTried = false;
  private readonly matrixSession = new MatrixShopSession((s) => connectMatrixShop(this.base, s));
  constructor(base: string) {
    // '/api' 처럼 상대 주소면 지금 열린 주소(kkakkaba.com 또는 www.kkakkaba.com) 기준 → 항상 같은 출처라 쿠키·Origin 문제가 없다
    const u = new URL(base, location.href);
    if (import.meta.env.VITE_MATRIX_SHOP_AUTH === '1' && u.origin !== location.origin) throw new Error('톡 통합 API는 같은 출처여야 합니다');
    if (u.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1)$/.test(u.hostname)) throw new Error('API 주소는 https만 허용합니다');
    this.base = u.toString().replace(/\/$/, '');
  }

  private async call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const publicRead = method === 'GET' && /^\/v1\/(features|company|ads|ads\/points-info|stores|news|events|feed\/live)(\?|$)/.test(path);
    const linked = import.meta.env.VITE_MATRIX_SHOP_AUTH === '1' && !publicRead;
    const session = linked ? savedTalkSession() : null;
    if (linked) {
      if (!session) throw new ApiFailure({ code: 'TALK_LOGIN_REQUIRED', message: '톡에 로그인한 뒤 이용해 주세요.', status: 401 });
      try { await this.matrixSession.ensure(session); }
      catch { throw new ApiFailure({ code: 'MATRIX_LINK_FAILED', message: '톡 계정과 쇼핑 계정을 연결하지 못했어요. 잠시 후 다시 시도해 주세요.', status: 503 }); }
      if (savedTalkSession()?.userId !== session.userId) throw new ApiFailure({ code: 'ACCOUNT_CHANGED', message: '계정이 변경됐어요. 다시 열어 주세요.', status: 401 });
      headers['X-Matrix-User'] = session.userId;
    }
    const token = await getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const key = method === 'POST' ? newIdempotencyKey() : undefined;
    if (key) headers['Idempotency-Key'] = key;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    let lastErr: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(`${this.base}${path}`, {
          method, headers, body: body === undefined ? undefined : JSON.stringify(body),
          credentials: 'same-origin', cache: 'no-store', // 같은 도메인 PHP 세션 재사용 가능
        });
        if (res.ok) {
          const data = await res.json();
          if (linked && savedTalkSession()?.userId !== session?.userId) throw new ApiFailure({ code: 'ACCOUNT_CHANGED', message: '계정이 변경됐어요. 다시 열어 주세요.', status: 401 });
          return data as T;
        }
        if (res.status === 401 && linked) this.matrixSession.reset();
        if (res.status === 401 && !linked && !this.guestTried) { // 자체 로그인: 게스트 계정 쿠키 발급 후 한 번 재시도 (결정 D-2)
          this.guestTried = true;
          await fetch(`${this.base}/v1/auth/guest`, { method: 'POST', credentials: 'same-origin', cache: 'no-store' });
          attempt--; continue;
        }
        const err = await res.json().catch(() => ({}));
        throw new ApiFailure({ code: err.code ?? 'HTTP_' + res.status, message: err.message ?? '요청을 처리하지 못했습니다', status: res.status, retryAfterMs: Number(res.headers.get('Retry-After') ?? 0) * 1000 || undefined });
      } catch (e) {
        if (e instanceof ApiFailure) throw e; // 서버가 답한 오류는 재시도하지 않음
        lastErr = e; // 네트워크 오류: 같은 멱등키로 재시도
        await new Promise((r) => setTimeout(r, 300 * 2 ** attempt));
      }
    }
    throw new ApiFailure({ code: 'NETWORK', message: '연결이 불안정합니다. 잠시 후 다시 시도하세요.', status: 0 });
    void lastErr;
  }

  raw = <T>(method: 'GET' | 'POST', path: string, body?: unknown) => {
    if (!/^\/v1\/[\w\/?=&%.-]*$/.test(path)) throw new Error('잘못된 API 경로');
    return this.call<T>(method, path, method === 'POST' ? (body ?? {}) : undefined);
  };
  summary = () => this.call<any>('GET', '/v1/rewards/summary');
  ledger = () => this.call<any>('GET', '/v1/rewards/ledger');
  claimAttendance = () => this.call<any>('POST', '/v1/rewards/attendance/claim');
  startTimer = () => this.call<any>('POST', '/v1/rewards/timer/start');
  claimTimer = () => this.call<any>('POST', '/v1/rewards/timer/claim');
  reserveTomorrow = () => this.call<any>('POST', '/v1/rewards/reserve');
  claimReserve = () => this.call<any>('POST', '/v1/rewards/reserve/claim');
  exchangeCatalog = () => this.call<any>('GET', '/v1/rewards/coupon-catalog');
  exchange = (itemId: string) => this.call<any>('POST', '/v1/rewards/exchanges', { itemId });
  coupons = () => this.call<any>('GET', '/v1/rewards/coupons');
  linkCode = () => this.call<any>('POST', '/v1/link/code');
  features = () => this.call<Partial<Record<Feature, boolean>>>('GET', '/v1/features');
  news = () => this.call<any>('GET', '/v1/news');
  events = (q: import('../events/events.ts').EventsQuery = {}) => {
    const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][]).toString();
    return this.call<any>('GET', `/v1/events${p ? `?${p}` : ''}`);
  };
  ads = () => this.call<{ ads: Ad[] }>('GET', '/v1/ads').then((r) => r.ads);
  adPointsInfo = () => this.call<AdPointsInfo>('GET', '/v1/ads/points-info');
  live = () => this.call<LiveOverview>('GET', '/v1/live');
  fun = () => this.call<FunStatus>('GET', '/v1/fun');
  funPlay = (kind: FunKind) => this.call<FunResult>('POST', `/v1/fun/${kind}`);
  jackpot = () => this.call<JackpotResult>('POST', '/v1/fun/jackpot');
  farm = () => this.call<FarmView>('GET', '/v1/farm');
  farmPlant = (crop: NonNullable<FarmView['crop']>) => this.call<FarmView>('POST', '/v1/farm/plant', { crop });
  farmDaily = () => this.call<FarmView>('POST', '/v1/farm/daily');
  farmActivity = () => this.call<FarmView>('POST', '/v1/farm/activity');
  farmWater = (count: number) => this.call<FarmView>('POST', '/v1/farm/water', { count });
  farmHarvest = () => this.call<FarmView>('POST', '/v1/farm/harvest');
  raffle = () => this.call<RaffleView>('GET', '/v1/raffle');
  raffleClaim = () => this.call<RaffleView>('POST', '/v1/raffle/claim');
  missions = () => this.call<MissionsView>('GET', '/v1/missions');
  missionsClaim = () => this.call<PointsResult>('POST', '/v1/missions/claim');
  ranking = (period: 'day' | 'week' | 'month' = 'week') => this.call<RankingView>('GET', `/v1/ranking?period=${period}`);
  invite = () => this.call<InviteView>('GET', '/v1/invite');
  inviteRedeem = (code: string) => this.call<PointsResult>('POST', '/v1/invite/redeem', { code });
  stamps = () => this.call<StampsView>('GET', '/v1/stamps');
  stamp = (storeId: string) => this.call<StampResult>('POST', `/v1/stamps/${encodeURIComponent(storeId)}`);
  lottoDraws = () => this.call<LottoDraws>('GET', '/v1/lotto/draws');
  healthClaim = (done: number) => this.call<PointsResult>('POST', '/v1/health/claim', { done });
  triviaBank = () => this.call<TriviaBank>('GET', '/v1/quiz/bank');
  triviaStart = (category: string) => this.call<TriviaRun>('POST', '/v1/quiz/bank/start', { category });
  badges = () => this.call<{ stats: BadgeStats }>('GET', '/v1/badges');
  triviaReport = (runId: string, n: number, reason: TriviaReportReason) => this.call<{ ok: true; duplicate: boolean }>('POST', `/v1/quiz/bank/${encodeURIComponent(runId)}/report`, { n, reason });
  triviaAnswer = (runId: string, n: number, choice: number) => this.call<TriviaAnswer>('POST', `/v1/quiz/bank/${encodeURIComponent(runId)}/answer`, { n, choice });
  liveRegister = (id: string) => this.call<LiveResult>('POST', `/v1/live/${encodeURIComponent(id)}/register`);
  liveBuy = (id: string) => this.call<LiveResult>('POST', `/v1/live/${encodeURIComponent(id)}/buy`);

  auctions = () => this.call<any>('GET', '/v1/auctions');
  auction = (id: string) => this.call<any>('GET', `/v1/auctions/${encodeURIComponent(id)}`);
  gameConfig = () => this.call<any>('GET', '/v1/game/config');
  activeRound = () => this.call<any>('GET', '/v1/rounds/active');
  getRound = (id: string) => this.call<any>('GET', `/v1/rounds/${encodeURIComponent(id)}`);
  createRound = (auctionId: string, bidPrice: string) => this.call<any>('POST', '/v1/rounds', { auctionId, bidPrice });
  discount = (id: string) => this.call<any>('POST', `/v1/rounds/${encodeURIComponent(id)}/discount`);
  boost = (id: string, item: ItemKind) => this.call<any>('POST', `/v1/rounds/${encodeURIComponent(id)}/boost`, { item });

  videoFeed = () => this.call<any>('GET', '/v1/videos/feed');
  startVideo = (videoId: string) => this.call<any>('POST', '/v1/videos/sessions', { videoId });
  heartbeat = (id: string, input: unknown) => this.call<any>('POST', `/v1/videos/sessions/${encodeURIComponent(id)}/heartbeat`, input);
  endVideo = (id: string, positionMs: number) => this.call<any>('POST', `/v1/videos/sessions/${encodeURIComponent(id)}/end`, { positionMs });

  stores = () => this.call<any>('GET', '/v1/stores');
  miniStatus = () => this.call<any>('GET', '/v1/minigames/status');
  memoryStart = (storeId: string | null, pairs: number) => this.call<any>('POST', '/v1/minigames/memory', { storeId, pairs });
  memoryFlip = (id: string, index: number) => this.call<any>('POST', `/v1/minigames/memory/${encodeURIComponent(id)}/flip`, { index });
  quizStart = (kind: QuizKind = 'quiz') => this.call<any>('POST', '/v1/minigames/quiz', { kind });
  quizAnswer = (id: string, q: number, choice: number) => this.call<any>('POST', `/v1/minigames/quiz/${encodeURIComponent(id)}/answer`, { q, choice });
  shootStart = (storeId: string, mode: 'rain' | 'boss' | 'swarm' = 'rain') => this.call<any>('POST', '/v1/minigames/shoot', { storeId, mode });
  shootFinish = (id: string, hits: unknown) => this.call<any>('POST', `/v1/minigames/shoot/${encodeURIComponent(id)}/finish`, { hits });

}
