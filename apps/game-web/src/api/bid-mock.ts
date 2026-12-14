/**
 * 개발용 실시간 입찰방 흉내 (서버 Bid 규칙과 같게):
 * - 5분 회차, 입찰은 무료(포인트를 쓰지 않음), 가장 높은 값을 부른 닉네임이 낙찰 → 낙찰 포인트만 받음
 * - 마감 30초 안에 입찰이 들어오면 마감을 30초 뒤로 미룸(막판 입찰 방지)
 * - 자동 입찰: 내 최대가까지 남보다 한 단위씩 높게 대신 불러 줌
 * 다른 참여자는 개발용 흉내 닉네임이다 (운영 서버에서는 실제 회원만).
 */
export interface BidEntry { nick: string; amount: number; at: string; me: boolean; auto?: boolean }
export interface BidRoom {
  id: string; item: { name: string; emoji: string; img?: string | null; store?: string | null };
  startPrice: number; step: number; top: number; leader: string | null; leaderMe: boolean;
  startsAt: string; endsAt: string; status: 'live' | 'ended'; bids: BidEntry[]; watchers: number; myMax: number | null; watching: boolean; winPoints: number;
}
export interface BidRooms { now: string; rooms: BidRoom[]; sample?: boolean }

const ITEMS = [
  { name: '제철 딸기 1kg', emoji: '🍓', start: 3000, step: 100 },
  { name: '동네 빵집 식빵 세트', emoji: '🍞', start: 2000, step: 100 },
  { name: '한우 국거리 300g', emoji: '🥩', start: 8000, step: 500 },
];
const NICKS = ['행운여우', '알뜰곰', '번개토끼', '시장왕', '달빛고래', '반값요정', '흥정고수', '동네단골'];
const PERIOD = 300_000, SNIPE = 30_000;

interface St { rounds: Record<string, { bids: BidEntry[]; endsAt: number; myMax: number | null; watching: boolean; lastSim: number }> }
const st: St = { rounds: {} };

function roomOf(i: number, now: number, myNick: string): BidRoom {
  const it = ITEMS[i]!, start = Math.floor((now + i * 100_000) / PERIOD) * PERIOD - i * 100_000, id = `b${i}-${start}`;
  const r = (st.rounds[id] ??= { bids: [], endsAt: start + PERIOD, myMax: null, watching: false, lastSim: start });
  // 흉내 참여자: 몇 초마다 한 번씩 조금 올려 부름 (값이 너무 오르면 멈춤)
  while (r.lastSim + 4000 < Math.min(now, r.endsAt)) {
    r.lastSim += 4000 + ((r.lastSim / 1000) % 5) * 900;
    const top = r.bids[0]?.amount ?? it.start - it.step, cap = it.start * 2.4;
    if (top + it.step > cap || (r.lastSim / 1000) % 3 === 0) continue;
    const nick = NICKS[Math.floor(r.lastSim / 4000) % NICKS.length]!;
    if (r.bids[0]?.nick === nick) continue;
    place(r, it.step, nick, top + it.step * (1 + (Math.floor(r.lastSim / 1000) % 2)), r.lastSim, false, myNick);
  }
  const top = r.bids[0];
  return { id, item: { name: it.name, emoji: it.emoji, img: it.img }, startPrice: it.start, step: it.step, top: top?.amount ?? 0, leader: top?.nick ?? null, leaderMe: !!top?.me,
    startsAt: new Date(start).toISOString(), endsAt: new Date(r.endsAt).toISOString(), status: now >= r.endsAt ? 'ended' : 'live', bids: r.bids.slice(0, 20),
    watchers: 12 + ((start / 1000 + i * 7) % 30), myMax: r.myMax, watching: r.watching, winPoints: 300 };
}

function place(r: St['rounds'][string], step: number, nick: string, amount: number, at: number, me: boolean, myNick: string, auto = false) {
  r.bids.unshift({ nick, amount, at: new Date(at).toISOString(), me, auto });
  if (r.endsAt - at < SNIPE) r.endsAt = at + SNIPE;
  // 내 자동 입찰이 남아 있으면 다른 사람 입찰에 한 단위 더 올려 대응
  if (!me && r.myMax && amount + step <= r.myMax) place(r, step, myNick, amount + step, at + 1, true, myNick, true);
}

export function bidMock(method: string, path: string, body: { amount?: number; max?: number | null; watch?: boolean } = {}, myNick = '나'): BidRooms | BidRoom {
  const now = Date.now();
  if (method === 'GET') return { now: new Date(now).toISOString(), rooms: ITEMS.map((_, i) => roomOf(i, now, myNick)), sample: true };
  const id = /\/v1\/bid\/([\w-]+)/.exec(path)?.[1] ?? '', i = Number(id.slice(1, 2));
  const room = roomOf(i, now, myNick), r = st.rounds[id];
  if (!r || room.status === 'ended') throw Object.assign(new Error('이미 끝난 경매예요'), { code: 'BID_ENDED', status: 409 });
  if (body.watch !== undefined) { r.watching = body.watch; return roomOf(i, now, myNick); }
  const min = (room.top || room.startPrice - room.step) + room.step;
  if (body.max !== undefined) r.myMax = body.max && body.max >= min ? body.max : null;
  const amount = body.amount ?? (r.myMax ? min : 0);
  if (amount) {
    if (amount < min) throw Object.assign(new Error(`${min.toLocaleString('ko-KR')}P 이상 불러 주세요`), { code: 'BID_LOW', status: 409 });
    if (amount % room.step) throw Object.assign(new Error(`${room.step}P 단위로 불러 주세요`), { code: 'BID_STEP', status: 409 });
    if (room.leaderMe) throw Object.assign(new Error('이미 최고 입찰자예요'), { code: 'BID_LEADING', status: 409 });
    place(r, room.step, myNick, amount, now, true, myNick);
  }
  return roomOf(i, now, myNick);
}
