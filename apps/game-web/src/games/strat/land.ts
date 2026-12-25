/** 영토 넓히기(전략): 번갈아 1~8 깃발을 빈 땅에 세운다. 옆의 더 약한 상대 깃발은 내 것이 되고, 옆의 내 깃발은 1씩 세진다(9까지). 성은 3점 */
import { dice, hex, mix, type Base, type Move, type Rules, type Side } from './core.ts';
export const LAND = hex([4, 5, 6, 7, 6, 5, 4]);
/** own: -2 호수, -1 빈 땅, 0·1 주인 */
export interface Land extends Base { own: number[]; val: number[]; castle: number[]; hand: [number[], number[]] }
/** 마지막에 두는 쪽이 유리해서 먼저 두는 쪽은 4점을 얹고 시작한다 */
export const HEAD = 4;
const pts = (s: Land, p: Side) => s.own.reduce((n, o, i) => n + (o === p ? (s.castle.includes(i) ? 3 : 1) : 0), p ? 0 : HEAD);
export const land: Rules<Land> = {
  id: 'bgland',
  setup(seed) {
    const order = mix(LAND.x.map((_, i) => i), dice(seed)), own = LAND.x.map(() => -1);
    order.slice(0, 5).forEach((i) => { own[i] = -2; });
    const hand = () => [1, 2, 3, 4, 5, 6, 7, 8].map(() => 2);
    return { turn: 0, win: -1, own, val: LAND.x.map(() => 0), castle: order.slice(5, 10).sort((a, b) => a - b), hand: [hand(), hand()] };
  },
  moves(s) {
    const out: Move[] = [], h = s.hand[s.turn];
    s.own.forEach((o, i) => { if (o === -1) h.forEach((n, k) => { if (n) out.push([i, k + 1]); }); });
    return out;
  },
  apply(s, [cell, v]) {
    const p = s.turn, own = s.own.slice(), val = s.val.slice(), hand: [number[], number[]] = [s.hand[0].slice(), s.hand[1].slice()];
    own[cell!] = p; val[cell!] = v!; hand[p][v! - 1]!--;
    for (const n of LAND.nb[cell!]!) if (own[n] === 1 - p && val[n]! < v!) own[n] = p; else if (own[n] === p) val[n] = Math.min(9, val[n]! + 1);
    const t: Land = { ...s, own, val, hand, turn: (1 - p) as Side };
    if (!own.includes(-1)) { const a = pts(t, 0), b = pts(t, 1); t.win = a === b ? 2 : a > b ? 0 : 1; }
    return t;
  },
  score: (s) => [pts(s, 0), pts(s, 1)],
  hide: (s) => s, guess: (s) => s,
  value(s, p) {
    // 빈 땅과 맞닿은 약한 깃발은 빼앗기기 쉬우니 덜 쳐 준다. 남은 큰 깃발은 조금 쳐 준다
    let v = p ? -HEAD : HEAD;
    s.own.forEach((o, i) => { if (o < 0) return; const w = s.castle.includes(i) ? 3 : 1, open = LAND.nb[i]!.some((n) => s.own[n] === -1); v += (o === p ? 1 : -1) * w * (open ? .45 + s.val[i]! * .06 : 1); });
    [0, 1].forEach((q) => s.hand[q as Side].forEach((n, k) => { v += (q === p ? 1 : -1) * n * k * .06; }));
    return Math.max(.02, Math.min(.98, .5 + v / 36));
  },
};
