import { getAccessToken } from '../bridge.ts';
import { TALK } from '../talk/flag.ts';
import { onceOk } from './once.ts';
import { connectShop, isPublicRead, savedTalkSession, shareLink, shopGate } from './talk-shop.ts';
import { ApiFailure, newIdempotencyKey, type Ad, type Feature, type MatrixAuthResult, type PointStats, type AdPointsInfo, type Api, type FunKind, type FunResult, type JackpotResult, type FunStatus, type FarmView, type RaffleView, type MissionsView, type PointsResult, type RankingView, type InviteView, type StampsView, type StampResult, type LottoDraws, type LiveOverview, type LiveResult, type TriviaAnswer, type TriviaBank, type TriviaRun, type TriviaReportReason, type BadgeStats, type ItemKind, type QuizKind } from './types.ts';

/**
 * 까까바 서버용 HTTP 구현. 계약(docs/openapi.yaml)을 까까바 서버가 구현한 뒤에만 쓴다.
 * - 토큰은 네이티브 앱 브리지에서 메모리로만 받는다 (URL·localStorage 저장 금지).
 * - 변경 요청은 Idempotency-Key를 붙이고, 네트워크 오류 재시도 때 같은 키를 쓴다.
 */
export class HttpApi implements Api {
  readonly mode = 'http' as const;
  private readonly base: string;
  private readonly guest = onceOk(async () => (await fetch(`${this.base}/v1/auth/guest`, { method: 'POST', credentials: 'same-origin', cache: 'no-store' })).ok);
  private readonly linkTalk = shareLink((s) => connectShop(this.base, s));
  constructor(base: string) {
    // '/api' 처럼 상대 주소면 지금 열린 주소(kkakkaba.com 또는 www.kkakkaba.com) 기준 → 항상 같은 출처라 쿠키·Origin 문제가 없다
    const u = new URL(base, location.href);
    if (u.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1)$/.test(u.hostname)) throw new Error('API 주소는 https만 허용합니다');
    this.base = u.toString().replace(/\/$/, '');
  }

  private async call<T>(method: 'GET' | 'POST', path: string, body?: unknown, noGuest = false): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    // 까까바톡: 포인트·할인권은 톡 계정의 것. 서버가 쿠키와 이 아이디가 다르면 401을 주므로 다른 탭의 계정과 섞이지 않는다
    const talk = TALK ? savedTalkSession() : null; // 로그인 필수 모드에서는 공개 조회도 401이 온다
    if (TALK && !talk && !isPublicRead(method, path)) throw new ApiFailure({ code: 'TALK_LOGIN_REQUIRED', message: '톡에 로그인한 뒤 이용해 주세요.', status: 401 });
    if (talk) headers['X-Matrix-User'] = talk.userId;
    let linked = false, guested = false;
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
        if (TALK) shopGate.closed = res.status === 404 && !res.headers.get('content-type')?.includes('json');
        if (res.ok) return (await res.json()) as T;
        if (res.status === 401 && talk && !linked) { // 쇼핑 쿠키가 없거나 다른 계정 것: 한 번 연결하고 같은 멱등키로 재시도
          linked = true;
          try { await this.linkTalk(talk); } catch (e) { if (e instanceof ApiFailure) throw e; throw new ApiFailure({ code: 'MATRIX_LINK_FAILED', message: '톡 계정과 쇼핑을 연결하지 못했어요. 잠시 후 다시 시도해 주세요.', status: 503 }); }
          attempt--; continue;
        }
        if (res.status === 401 && !TALK && !guested && !noGuest) { // 자체 로그인: 게스트 계정 쿠키 발급 후 한 번 재시도 (결정 D-2)
          guested = true;
          await this.guest();
          attempt--; continue;
        }
        const err = await res.json().catch(() => ({}));
        const code = String(err.code ?? 'HTTP_' + res.status), off = [404, 501].includes(res.status) || /OFF|DISABLED|NOT_IMPL/.test(code); // 아직 만들고 있거나 꺼 둔 기능
        if (off || !/[가-힣]/.test(err.message ?? '')) console.warn('api', res.status, code); // 숨긴 까닭은 개발용으로만 남긴다 (주소·내용은 남기지 않음)
        throw new ApiFailure({ code, message: off ? '업데이트 중이에요. 조금 뒤에 다시 이용해 주세요.' : /[가-힣]/.test(err.message ?? '') ? err.message : '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.', status: res.status, retryAfterMs: Number(res.headers.get('Retry-After') ?? 0) * 1000 || undefined });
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
    // 목표 API도 공통 인증·멱등 키·같은 키 재시도를 그대로 사용한다.
    path = path.replace(/[!'()]/g, (x) => `%${x.charCodeAt(0).toString(16)}`); // encodeURIComponent가 남기는 글자(방 번호는 !로 시작한다)
    if (!/^\/v1\/[\w\/?=&%.+*-]*$/.test(path)) throw new Error('잘못된 API 경로');
    return this.call<T>(method, path, method === 'POST' ? (body ?? {}) : undefined);
  };
  auction2Rooms = () => this.call<import('./types.ts').Auction2Rooms>('GET', '/v1/auction2/rooms');
  auction2Bid = (id: string, amount: number) => this.call<import('./types.ts').Auction2Room>('POST', `/v1/auction2/${encodeURIComponent(id)}/bid`, { amount });
  summary = () => this.call<any>('GET', '/v1/rewards/summary');
  ledger = () => this.call<any>('GET', '/v1/rewards/ledger');
  pointStats = (days: number) => this.call<PointStats>('GET', `/v1/rewards/stats?days=${[7, 30, 90].includes(days) ? days : 7}`);
  claimAttendance = () => this.call<any>('POST', '/v1/rewards/attendance/claim');
  startTimer = () => this.call<any>('POST', '/v1/rewards/timer/start');
  claimTimer = () => this.call<any>('POST', '/v1/rewards/timer/claim');
  reserveTomorrow = () => this.call<any>('POST', '/v1/rewards/reserve');
  claimReserve = () => this.call<any>('POST', '/v1/rewards/reserve/claim');
  exchangeCatalog = () => this.call<any>('GET', '/v1/rewards/coupon-catalog');
  exchange = (itemId: string) => this.call<any>('POST', '/v1/rewards/exchanges', { itemId });
  coupons = () => this.call<any>('GET', '/v1/rewards/coupons');
  linkCode = () => this.call<any>('POST', '/v1/link/code');
  matrixLogin = (accessToken: string) => this.call<MatrixAuthResult>('POST', '/v1/auth/matrix', { accessToken }, true);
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
  stamp = (storeId: string, code?: string) => this.call<StampResult>('POST', `/v1/stamps/${encodeURIComponent(storeId)}`, code ? { code } : undefined);
  lottoDraws = () => this.call<LottoDraws>('GET', '/v1/lotto/draws');
  healthClaim = (done: number) => this.call<PointsResult>('POST', '/v1/health/claim', { done });
  triviaBank = () => this.call<TriviaBank>('GET', '/v1/quiz/bank');
  triviaStart = (category: string) => this.call<TriviaRun>('POST', '/v1/quiz/bank/start', { category });
  badges = () => this.call<{ stats: BadgeStats }>('GET', '/v1/badges');
  triviaReport = (runId: string, n: number, reason: TriviaReportReason) => this.call<{ ok: true; duplicate: boolean }>('POST', `/v1/quiz/bank/${encodeURIComponent(runId)}/report`, { n, reason });
  triviaAnswer = (runId: string, n: number, choice: number) => this.call<TriviaAnswer>('POST', `/v1/quiz/bank/${encodeURIComponent(runId)}/answer`, { n, choice });
  liveResults = () => this.call<import('../auction/results.ts').LiveOutcomes>('GET', '/v1/live/results');
  liveRegister = (id: string) => this.call<LiveResult>('POST', `/v1/live/${encodeURIComponent(id)}/register`);
  liveBuy = (id: string) => this.call<LiveResult>('POST', `/v1/live/${encodeURIComponent(id)}/buy`);

  auctions = () => this.call<any>('GET', '/v1/auctions');
  auction = (id: string) => this.call<any>('GET', `/v1/auctions/${encodeURIComponent(id)}`);
  gameConfig = () => this.call<any>('GET', '/v1/game/config');
  activeRound = () => this.call<any>('GET', '/v1/rounds/active');
  getRound = (id: string) => this.call<any>('GET', `/v1/rounds/${encodeURIComponent(id)}`);
  createRound = (auctionId: string, bidPrice: string) => this.call<any>('POST', '/v1/rounds', { auctionId, bidPrice });
  discount = (id: string) => this.call<any>('POST', `/v1/rounds/${encodeURIComponent(id)}/discount`);
  boost = (id: string, item: ItemKind | 'restart', expectedPoints?: number) => this.call<any>('POST', `/v1/rounds/${encodeURIComponent(id)}/boost`, expectedPoints === undefined ? { item } : { item, expectedPoints: Math.trunc(expectedPoints) });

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
