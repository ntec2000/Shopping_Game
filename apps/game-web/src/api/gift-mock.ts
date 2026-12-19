/** 개발용 대화방 선물과 봉투. 다른 브라우저에서도 열리게 종류와 금액을 번호에 담는다 (서버는 그렇게 하지 않는다) */
import type { Envelope, Gift } from '../talk/gift-data.ts';
import { putCoupon, takeCoupon, type WalletCoupon } from './prize-mock.ts';
const KEY = 'kkb-gift-mock', DAY = 86_400_000;
interface St { gifts: (Gift & { coupon?: WalletCoupon })[]; env: Envelope[] }
const load = (): St => { try { return JSON.parse(localStorage.getItem(KEY) ?? '') as St; } catch { return { gifts: [], env: [] }; } };
const err = (status: number, code: string, message: string) => ({ status, code, message });
const hex = (n: number, w: number) => n.toString(16).padStart(w, '0');
export function giftMock(method: string, p: string, body: Record<string, unknown>, o: { now: number; points: () => number; credit: (a: number, why: string, key: string) => unknown }): unknown {
  const st = load(), done = <T>(x: T) => { localStorage.setItem(KEY, JSON.stringify(st)); return x; }, id = (head: string) => head + [...crypto.getRandomValues(new Uint8Array(16))].map((b) => hex(b, 2)).join('').slice(head.length), memo = String(body.memo ?? '').trim().slice(0, 30);
  const [, , top, gid = '', way = ''] = p.split('/'), env = top === 'envelopes';
  const pay = (n: number) => { if (!Number.isInteger(n) || n < 100 || n > 1000) throw err(422, 'BAD_AMOUNT', '한 번에 100~1,000P까지 보낼 수 있어요'); if (o.points() < n) throw err(422, 'INSUFFICIENT_POINTS', '포인트가 부족해요'); };
  if (env && method === 'POST' && !gid) {
    const count = Number(body.count), each = Math.floor(Number(body.total) / count); pay(Number(body.total)); if (!(count >= 2 && count <= 20) || each < 10) throw err(422, 'BAD_COUNT', '2~20명, 한 사람에게 10P 이상이어야 해요');
    const x: Envelope = { id: id(`ee${hex(each * count, 4)}${hex(count, 2)}`), total: each * count, count, each, memo: memo || '포인트 봉투', until: o.now + DAY, opened: 0, left: count, expired: false, mine: false, sender: true, received: 0, refund: 0 }; o.credit(-x.total, '포인트 봉투 보냄', `pgift:envelope-out:${x.id}`); st.env.unshift(x); return done(x);
  }
  if (env) {
    let x = st.env.find((e) => e.id === gid); if (!x) { if (!gid.startsWith('ee')) throw err(404, 'NOT_FOUND', '없는 봉투예요'); const total = parseInt(gid.slice(2, 6), 16), count = parseInt(gid.slice(6, 8), 16); x = { id: gid, total, count, each: total / count, memo: '포인트 봉투', until: o.now + DAY, opened: 0, left: count, expired: false, mine: false, sender: false, received: 0, refund: 0 }; st.env.unshift(x); }
    if (way === 'open') { if (x.sender) throw err(422, 'SELF_GIFT', '보낸 사람은 열 수 없어요'); if (x.mine) throw err(409, 'ALREADY_OPENED', '이미 연 봉투예요'); x.mine = true; x.received = x.each; x.opened++; x.left--; o.credit(x.each, '포인트 봉투 받음', `pgift:envelope-in:${x.id}`); }
    return done(x);
  }
  if (method === 'POST' && !gid) {
    const points = body.kind === 'points', amount = points ? Number(body.amount) : 0; if (points) pay(amount);
    const coupon = points ? undefined : takeCoupon(String(body.code)); if (!points && !coupon) throw err(404, 'NOT_FOUND', '보낼 수 없는 할인권이에요');
    const x: St['gifts'][number] = { id: id(points ? `aa${hex(amount, 4)}` : 'cc'), kind: points ? 'points' : 'coupon', title: coupon?.title ?? `${amount}P`, amount, memo, status: 'waiting', sent: true, who: String(body.to ?? ''), at: o.now, until: o.now + DAY, coupon };
    if (points) o.credit(-amount, '포인트 선물 보냄', `pgift:out:${x.id}`); st.gifts.unshift(x); return done(x);
  }
  if (!gid) return { rows: st.gifts };
  let x = st.gifts.find((g) => g.id === gid);
  if (!x) { if (!/^(aa|cc)/.test(gid)) throw err(404, 'NOT_FOUND', '없는 선물이에요'); const points = gid.startsWith('aa'), amount = points ? parseInt(gid.slice(2, 6), 16) : 0; x = { id: gid, kind: points ? 'points' : 'coupon', title: points ? `${amount}P` : '1,000원 할인권', amount, memo: '', status: 'waiting', sent: false, who: '친구', at: o.now, until: o.now + DAY }; st.gifts.unshift(x); }
  if (way) {
    if (x.status !== 'waiting') throw err(409, 'GIFT_DONE', '이미 끝난 선물이에요'); if (x.sent !== (way === 'cancel')) throw err(403, 'FORBIDDEN', '할 수 없는 일이에요');
    x.status = way === 'accept' ? 'accepted' : way === 'decline' ? 'declined' : 'canceled';
    if (way === 'cancel') { if (x.coupon) putCoupon(x.coupon); else o.credit(x.amount, '포인트 선물 취소', `pgift:back:${x.id}`); }
    if (way === 'accept') { if (x.kind === 'points') o.credit(x.amount, '포인트 선물 받음', `pgift:in:${x.id}`); else putCoupon({ code: x.id.slice(0, 10).toUpperCase(), storeId: '', storeName: '선물 받은 할인권', title: x.title, kind: 'discount', validUntil: new Date(o.now + 14 * DAY).toISOString().slice(0, 10), status: 'ready' }); }
  }
  return done(x);
}
