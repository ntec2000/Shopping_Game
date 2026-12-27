/** 시장 골목(유로): 진열대에서 가게를 사서 내 골목 3×3에 놓는다. 가게마다 점수 나는 자리가 다르다. 장사를 하면 돈을 번다 */
import { dice, mix, type Base, type Move, type Rules, type Side } from './core.ts';
export interface Shop { name: string; cost: number; tip: string }
export const SHOPS: Shop[] = [
  { name: '분식집', cost: 2, tip: '1점. 장사할 때마다 1냥 더 벌어요' },
  { name: '과일 가게', cost: 2, tip: '옆에 있는 다른 종류 가게마다 1점' },
  { name: '꽃집', cost: 3, tip: '옆에 붙은 꽃집마다 2점' },
  { name: '책방', cost: 3, tip: '옆에 책방이 없으면 4점, 있으면 1점' },
  { name: '찻집', cost: 4, tip: '내 골목에 있는 가게 종류마다 1점' },
];
export const EXTRA = [0, 0, 1, 2]; // 진열대 뒤쪽 칸은 웃돈
export const ROUNDS = 14;
export interface Market extends Base { round: number; bag: number[]; offer: number[]; coin: [number, number]; alley: [number[], number[]] }
export const near = (c: number) => [c % 3 ? c - 1 : -1, c % 3 < 2 ? c + 1 : -1, c - 3, c + 3].filter((n) => n >= 0 && n < 9);
export function shopPoint(a: number[], c: number): number {
  const k = a[c]!, by = near(c).map((n) => a[n]!).filter((v) => v >= 0);
  if (k === 0) return 1;
  if (k === 1) return new Set(by.filter((v) => v !== 1)).size;
  if (k === 2) return by.filter((v) => v === 2).length * 2;
  if (k === 3) return by.includes(3) ? 1 : 4;
  return k === 4 ? new Set(a.filter((v) => v >= 0)).size : 0;
}
export const earnOf = (s: Market, p: Side) => 2 + s.alley[p].filter((k) => k === 0).length;
export const priceOf = (s: Market, slot: number) => SHOPS[s.offer[slot]!]!.cost + EXTRA[slot]!;
const total = (s: Market, p: Side) => s.alley[p].reduce((n, k, c) => n + (k >= 0 ? shopPoint(s.alley[p], c) : 0), 0) + Math.floor(s.coin[p] / 3);
export const market: Rules<Market> = {
  id: 'bgmarket',
  setup(seed) {
    const bag = mix(Array.from({ length: 40 }, (_, i) => i % 5), dice(seed));
    return { turn: 0, win: -1, round: 1, offer: bag.splice(0, 4), bag, coin: [3, 3], alley: [new Array<number>(9).fill(-1), new Array<number>(9).fill(-1)] };
  },
  /** [0] 장사하기, [1, 진열대 칸, 놓을 자리] 가게 사기 */
  moves(s) {
    const out: Move[] = [[0]], a = s.alley[s.turn];
    s.offer.forEach((k, i) => { if (k >= 0 && priceOf(s, i) <= s.coin[s.turn]) a.forEach((v, c) => { if (v < 0) out.push([1, i, c]); }); });
    return out;
  },
  apply(s, m) {
    const p = s.turn, t: Market = { ...s, bag: s.bag.slice(), offer: s.offer.slice(), coin: [s.coin[0], s.coin[1]], alley: [s.alley[0].slice(), s.alley[1].slice()], turn: (1 - p) as Side };
    if (m[0] === 0) t.coin[p] += earnOf(s, p);
    else { t.coin[p] -= priceOf(s, m[1]!); t.alley[p][m[2]!] = s.offer[m[1]!]!; t.offer.splice(m[1]!, 1); t.offer.push(t.bag.length ? t.bag.shift()! : -1); }
    if (p === 1) {
      if (t.round >= ROUNDS || t.alley.some((a) => !a.includes(-1))) { const [a, b] = market.score(t); t.win = a === b ? 2 : a > b ? 0 : 1; } else t.round++;
    }
    return t;
  },
  score: (s) => [total(s, 0), total(s, 1)],
  hide: (s) => ({ ...s, bag: s.bag.slice().sort((a, b) => a - b) }), // 남은 종류 수는 알 수 있지만 순서는 모른다
  guess: (s, rnd) => ({ ...s, bag: mix(s.bag.slice(), (n) => Math.floor(rnd() * n)) }),
  value(s, p) {
    const left = ROUNDS - s.round, side = (q: Side) => {
      const a = s.alley[q], n = a.filter((k) => k >= 0).length, pt = a.reduce((v, k, c) => v + (k >= 0 ? shopPoint(a, c) : 0), 0);
      return pt + n * .6 + s.coin[q] * (left > 1 ? .7 : .34) + a.filter((k) => k === 0).length * Math.min(left, 9 - n) * .25;
    };
    return Math.max(.02, Math.min(.98, .5 + (side(p) - side((1 - p) as Side)) / 24));
  },
};
