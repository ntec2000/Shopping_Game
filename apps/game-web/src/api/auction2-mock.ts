import { auction2Hash as hash } from '../auction/auction2-proof.ts';
/** 기기 안 미리보기. 실제 포인트는 주지 않으며 서버 응답의 비공개 규칙도 지킨다. */
import { ApiFailure, type Auction2Mode, type Auction2Room, type Auction2Rooms } from './types.ts';

const modes: Auction2Mode[] = ['sealed', 'unique', 'candy'];
const maxAmount = 9007199254740900;
type Bid = { user: string; nick: string; amount: number; at: number };
type Round = { view: Auction2Room; end: number; nonce: string; bids: Bid[]; winner?: string };
const no = (status: number, code: string, message: string): never => { throw new ApiFailure({ status, code, message }); };
export class Auction2Mock {
  private rounds: Round[] = [];
  private queue: Promise<unknown> = Promise.resolve();

  call(method: string, path: string, body: Record<string, unknown>, nick: string, enabled = false, now = Date.now(), user = 'me'): Promise<unknown> {
    const run = () => this.handle(method, path, body, nick, enabled, now, user);
    const job = this.queue.then(run); this.queue = job.catch(() => {}); return job;
  }

  private async create(mode: Auction2Mode, now: number): Promise<Round> {
    const latest = now + 300000, window = mode === 'candy' ? latest - 60000 : latest;
    const end = mode === 'candy' ? window + crypto.getRandomValues(new Uint32Array(1))[0]! % 60000 : latest;
    const nonce = [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, '0')).join('');
    const id = crypto.randomUUID().replaceAll('-', '');
    const view: Auction2Room = { id, mode, item: { name: '연습용 동네 상품', emoji: '🎁' }, status: 'live', startPrice: mode === 'unique' ? 10 : 1000,
      step: mode === 'unique' ? 10 : 100, maxAmount, winPoints: 300, startsAt: new Date(now).toISOString(), windowAt: new Date(window).toISOString(), latestAt: new Date(latest).toISOString(), participantCount: 0, myAmounts: [] };
    if (mode === 'candy') view.commitment = await hash(`${id}:${end}:${nonce}`);
    const r = { view, end, nonce, bids: [] }; this.rounds.unshift(r); return r;
  }

  private settle(r: Round) {
    const mode = r.view.mode, bids = r.bids.filter((b) => b.at < r.end);
    let ranked: Bid[];
    if (mode === 'unique') {
      const counts = new Map<number, number>();
      for (const b of bids) counts.set(b.amount, (counts.get(b.amount) ?? 0) + 1);
      ranked = bids.filter((b) => counts.get(b.amount) === 1).sort((a, b) => a.amount - b.amount);
    } else ranked = [...bids].sort((a, b) => b.amount - a.amount || a.at - b.at);
    const win = ranked[0]; r.winner = win?.user;
    Object.assign(r.view, { status: 'ended', endsAt: new Date(r.end).toISOString(), winner: win?.nick ?? null,
      price: win ? (mode === 'sealed' ? ranked[1]?.amount ?? r.view.startPrice : win.amount) : null, awardedPoints: 0 });
    if (mode === 'candy') r.view.reveal = { endMs: r.end, nonce: r.nonce };
  }

  private view(r: Round, user: string): Auction2Room {
    const v = { ...r.view, participantCount: new Set(r.bids.map((b) => b.user)).size, myAmounts: r.bids.filter((b) => b.user === user).map((b) => b.amount) };
    if (r.view.mode === 'candy') {
      const lead = r.bids.at(-1);
      Object.assign(v, { top: lead?.amount ?? null, leader: lead?.nick ?? null, leaderMe: lead?.user === user });
    }
    if (v.status === 'ended') v.winnerMe = r.winner === user;
    return structuredClone(v);
  }

  private async handle(method: string, path: string, body: Record<string, unknown>, nick: string, enabled: boolean, now: number, user: string): Promise<Auction2Room | Auction2Rooms> {
    if (!enabled) return no(403, 'FEATURE_OFF', '지금은 쉬고 있는 기능이에요');
    if (method === 'GET' && path === '/v1/auction2/rooms') {
      const rooms: Auction2Room[] = [], history = {} as Auction2Rooms['history'];
      for (const mode of modes) {
        let r = this.rounds.find((x) => x.view.mode === mode && x.view.status === 'live');
        if (r && now >= r.end) { this.settle(r); r = undefined; }
        r ??= await this.create(mode, now); rooms.push(this.view(r, user));
        history[mode] = this.rounds.filter((x) => x.view.mode === mode && x.view.status === 'ended').slice(0, 5).map((x) => this.view(x, user));
      }
      return { now: new Date(now).toISOString(), nickname: nick || null, rooms, history };
    }
    const id = /^\/v1\/auction2\/([a-f0-9]{32})\/bid$/.exec(path)?.[1];
    if (method !== 'POST' || !id) return no(404, 'NOT_FOUND', '없는 경로예요');
    if (Object.keys(body).some((k) => k !== 'amount')) return no(400, 'UNKNOWN_FIELD', '입찰 금액만 보내 주세요');
    const r = this.rounds.find((x) => x.view.id === id);
    if (!r || r.view.status !== 'live' || now >= r.end) return no(409, 'BID_ENDED', '이미 끝난 경매예요. 새로고침해 주세요');
    if (!nick) return no(403, 'NICK_REQUIRED', '닉네임을 먼저 정해 주세요');
    const v = r.view, mine = r.bids.filter((b) => b.user === user), lead = r.bids.at(-1), amount = body.amount;
    const min = v.mode === 'candy' && lead ? lead.amount + v.step : v.startPrice;
    if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < min || amount > maxAmount || amount % v.step) return no(400, 'BAD_AMOUNT', '입찰 금액과 단위를 확인해 주세요');
    if ((v.mode === 'sealed' && mine.length >= 1) || (v.mode === 'unique' && mine.length >= 5)) return no(409, 'BID_LIMIT', '이 회차의 입찰 횟수를 다 썼어요');
    if (v.mode === 'unique' && mine.some((b) => b.amount === amount)) return no(409, 'BID_DUPLICATE', '이미 쓴 금액이에요');
    if (v.mode === 'candy' && lead?.user === user) return no(409, 'BID_LEADING', '이미 최고 입찰자예요');
    if (this.rounds.flatMap((x) => x.bids).filter((b) => b.user === user && b.at > now - 1000).length >= 2) return no(429, 'BID_RATE', '초당 두 번까지 입찰할 수 있어요');
    r.bids.push({ user, nick, amount, at: now }); return this.view(r, user);
  }
}
export const auction2Mock = new Auction2Mock();
