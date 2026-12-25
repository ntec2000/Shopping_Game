/** 섬 개척(자원 교역): 주사위에 맞은 땅에서 자원이 나온다. 자원을 모으고 시장에서 바꿔 천막과 마을을 늘린다. 주사위는 자원만 정하고 아무것도 걸지 않는다 */
import { hex, dice, mix, type Base, type Move, type Rules, type Side } from './core.ts';
export const ISLE = hex([3, 4, 5, 4, 3]);
export const GOODS = ['나무', '흙', '밀', '철'];
/** 천막, 마을 값 */
export const COST = [[1, 1, 1, 0], [0, 0, 2, 2]];
export const NEED = 12, LIMIT = 60;
/** land: 0~3 자원, -1 모래땅. num: 1~6. own·lv: 주인과 단계(1 천막, 2 마을). step 0~3은 첫 천막 고르기 */
export interface Isle extends Base { rng: number; land: number[]; num: number[]; own: number[]; lv: number[]; res: [number[], number[]]; step: number; roll: number }
export function band(s: Isle, p: Side): number {
  const seen = new Set<number>(); let top = 0;
  s.own.forEach((o, i) => { if (o !== p || seen.has(i)) return; let n = 0; const q = [i]; seen.add(i); while (q.length) { const c = q.pop()!; n++; for (const x of ISLE.nb[c]!) if (s.own[x] === p && !seen.has(x)) { seen.add(x); q.push(x); } } top = Math.max(top, n); });
  return top;
}
const pts = (s: Isle, p: Side) => s.lv.reduce((n, v, i) => n + (s.own[i] === p ? v : 0), 0) + (band(s, p) > band(s, (1 - p) as Side) ? 2 : 0);
const can = (r: number[], c: number[]) => c.every((v, i) => r[i]! >= v);
/** 다음 차례: 주사위를 굴려 두 사람 모두 자원을 받는다 */
function next(t: Isle): Isle {
  t.turn = (1 - t.turn) as Side; t.step++;
  t.rng = (t.rng * 48271) % 2147483647; t.roll = t.rng % 6 + 1;
  t.own.forEach((o, i) => { if (o >= 0 && t.num[i] === t.roll && t.land[i]! >= 0) t.res[o as Side][t.land[i]!]! += t.lv[i]!; });
  return t;
}
export const isle: Rules<Isle> = {
  id: 'bgisle',
  setup(seed) {
    const d = dice(seed), land = mix([0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, -1], d), nums = mix(Array.from({ length: 18 }, (_, i) => i % 6 + 1), d); let k = 0;
    return { turn: 0, win: -1, rng: d(2147483646) + 1, land, num: land.map((v) => (v < 0 ? 0 : nums[k++]!)), own: land.map(() => -1), lv: land.map(() => 0), res: [[1, 1, 1, 0], [1, 1, 1, 1]], step: 0, roll: 0 };
  },
  /** [1, 칸] 천막, [2, 칸] 마을, [3, 줄 것, 받을 것] 시장에서 3대 1로 바꾸기, [0] 차례 마치기 */
  moves(s) {
    const p = s.turn, r = s.res[p], out: Move[] = [];
    if (s.step < 4) { s.own.forEach((o, i) => { if (o < 0 && s.land[i]! >= 0 && !ISLE.nb[i]!.some((n) => s.own[n]! >= 0)) out.push([1, i]); }); return out; }
    if (can(r, COST[0]!)) s.own.forEach((o, i) => { if (o < 0 && ISLE.nb[i]!.some((n) => s.own[n] === p)) out.push([1, i]); });
    if (can(r, COST[1]!)) s.own.forEach((o, i) => { if (o === p && s.lv[i] === 1) out.push([2, i]); });
    r.forEach((v, a) => { if (v >= 3) for (let b = 0; b < 4; b++) if (b !== a) out.push([3, a, b]); });
    out.push([0]);
    return out;
  },
  apply(s, m) {
    const p = s.turn, t: Isle = { ...s, own: s.own.slice(), lv: s.lv.slice(), res: [s.res[0].slice(), s.res[1].slice()] }, r = t.res[p];
    if (s.step < 4) {
      t.own[m[1]!] = p; t.lv[m[1]!] = 1;
      if (s.step === 3) { t.turn = 1; return next(t); } // 고르는 순서 0·1·1·0, 그다음 0번부터
      t.step++; t.turn = [1, 1, 0][s.step] as Side; return t;
    }
    if (m[0] === 3) { r[m[1]!]! -= 3; r[m[2]!]!++; return t; }
    if (m[0]) { COST[m[0] - 1]!.forEach((v, i) => { r[i]! -= v; }); t.own[m[1]!] = p; t.lv[m[1]!]!++; }
    if (pts(t, p) >= NEED) { t.win = p; return t; }
    if (m[0]) return t;
    if (s.step >= LIMIT + 3) { const d = pts(t, 0) - pts(t, 1); t.win = d ? (d > 0 ? 0 : 1) : 2; return t; }
    return next(t);
  },
  score: (s) => [pts(s, 0), pts(s, 1)],
  hide: (s) => ({ ...s, rng: 0 }), // 다음 주사위 값은 아무도 모른다
  guess: (s, rnd) => ({ ...s, rng: 1 + Math.floor(rnd() * 2147483645) }),
  value(s, p) {
    const side = (q: Side) => {
      const make = [0, 0, 0, 0]; let room = 0;
      s.own.forEach((o, i) => { if (o === q && s.land[i]! >= 0) make[s.land[i]!]! += s.lv[i]!; else if (o < 0 && ISLE.nb[i]!.some((n) => s.own[n] === q)) room++; });
      const r = s.res[q], camp = COST[0]!.reduce((n, v, i) => n + Math.min(v, r[i]!), 0) / 3, town = COST[1]!.reduce((n, v, i) => n + Math.min(v, r[i]!), 0) / 4;
      return pts(s, q) * 1 + make.reduce((n, v) => n + Math.min(v, 3) * .25 + (v ? .3 : 0), 0) + Math.max(camp, town) * .6 + Math.min(8, r.reduce((a, b) => a + b, 0)) * .07 + Math.min(room, 4) * .12;
    };
    return Math.max(.02, Math.min(.98, .5 + (side(p) - side((1 - p) as Side)) / 16));
  },
};
