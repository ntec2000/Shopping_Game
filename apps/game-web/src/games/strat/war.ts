/** 고지 점령(헥스 워게임): 부대 다섯으로 깃발 고지를 차지한다. 주사위 없이 지형과 지원만으로 피해가 정해진다 */
import { hex, dice, type Base, type Move, type Rules, type Side } from './core.ts';
export const WAR = hex([7, 6, 7, 6, 7, 6, 7, 6, 7]);
export const KINDS = [
  { name: '보병', hp: 5, move: 2, tip: '튼튼해요. 두 칸 움직이고 옆 칸을 공격해요' },
  { name: '기병', hp: 4, move: 4, tip: '네 칸 움직여요. 들판에 있는 적에게 피해를 1 더 줘요' },
  { name: '포병', hp: 3, move: 2, tip: '세 칸 떨어진 적까지 쏴요. 움직인 차례에는 못 쏘고 반격도 못 해요' },
] as const;
export const GOAL = 8, TURNS = 40;
// 위 절반만 적는다. 아래 절반은 반 바퀴 돌린 모양이라 두 편이 똑같다. .들판 f숲 h언덕 w물 *고지
const HALF = [
  '....... .f..f. ..h.f.. f.w..h *.f', '....... ..ff.. .h...h. ..wf.. *w.',
  '....... f....f ..fh... .h..w. *..', '....... .h..h. ...w... ff..f. *f.',
].map((s) => s.replaceAll(' ', ''));
export const MAPS = HALF.map((s) => `${s}*${[...s].reverse().join('')}`);
export interface Unit { k: number; hp: number; at: number }
/** u: 0~4는 0번 편, 5~9는 1번 편. left: 이번 차례에 남은 명령 */
export interface War extends Base { map: number; tn: number; left: number; used: number[]; u: Unit[]; vp: [number, number] }
export const sideOf = (i: number): Side => (i < 5 ? 0 : 1);
const cover = (c: string) => c === 'f' || c === 'h';
export const unitAt = (s: War, cell: number) => s.u.findIndex((u) => u.hp > 0 && u.at === cell);
/** 갈 수 있는 칸. 숲·언덕은 두 걸음, 적 옆에 닿으면 멈춘다 */
export function reach(s: War, i: number): number[] {
  const map = MAPS[s.map]!, me = sideOf(i), at = s.u[i]!.at, left = new Map([[at, KINDS[s.u[i]!.k]!.move as number]]), q = [at];
  const foe = new Set<number>(), full = new Set<number>();
  s.u.forEach((u, j) => { if (u.hp > 0) { full.add(u.at); if (sideOf(j) !== me) WAR.nb[u.at]!.forEach((n) => foe.add(n)); } });
  while (q.length) {
    const c = q.shift()!; if (c !== at && foe.has(c)) continue;
    for (const n of WAR.nb[c]!) {
      if (map[n] === 'w' || full.has(n)) continue;
      const v = left.get(c)! - (cover(map[n]!) ? 2 : 1);
      if (v >= 0 && v > (left.get(n) ?? -1)) { left.set(n, v); q.push(n); }
    }
  }
  left.delete(at);
  return [...left.keys()].sort((a, b) => a - b);
}
/** i가 at에서 j를 칠 때 피해 */
export function hit(s: War, i: number, at: number, j: number): number {
  const map = MAPS[s.map]!, t = s.u[j]!, c = map[t.at]!;
  const help = s.u.some((u, x) => x !== i && u.hp > 0 && sideOf(x) === sideOf(i) && WAR.dist(u.at, t.at) === 1);
  void at;
  return Math.max(1, 2 + (help ? 1 : 0) + (s.u[i]!.k === 1 && !cover(c) ? 1 : 0) - (cover(c) ? 1 : 0));
}
const targets = (s: War, i: number, at: number) => s.u.map((_, j) => j).filter((j) => s.u[j]!.hp > 0 && sideOf(j) !== sideOf(i) && (s.u[i]!.k === 2 ? at === s.u[i]!.at && WAR.dist(at, s.u[j]!.at) <= 3 : WAR.dist(at, s.u[j]!.at) === 1));
const holds = (s: War, p: Side) => s.u.filter((u, i) => u.hp > 0 && sideOf(i) === p && MAPS[s.map]![u.at] === '*').length;
const power = (s: War, p: Side) => s.u.reduce((n, u, i) => n + (sideOf(i) === p ? u.hp : 0), 0);
export const war: Rules<War> = {
  id: 'bgwar',
  setup(seed) {
    const top: [number, number][] = [[1, 0], [0, 1], [2, 2], [0, 3], [0, 5]];
    const mk = (f: (c: number) => number) => top.map(([k, c]) => ({ k, hp: KINDS[k]!.hp as number, at: f(c) }));
    return { turn: 0, win: -1, map: dice(seed)(MAPS.length), tn: 1, left: 1, used: [], u: [...mk((c) => WAR.n - 1 - c), ...mk((c) => c)], vp: [0, 0] };
  },
  /** [부대, 갈 칸, 칠 부대 또는 -1], [-1] 차례 마치기 */
  moves(s) {
    const out: Move[] = [];
    s.u.forEach((u, i) => {
      if (u.hp <= 0 || sideOf(i) !== s.turn || s.used.includes(i)) return;
      for (const c of [u.at, ...reach(s, i)]) { if (c !== u.at) out.push([i, c, -1]); for (const j of targets(s, i, c)) out.push([i, c, j]); }
    });
    out.push([-1]);
    return out;
  },
  apply(s, m) {
    const p = s.turn, t: War = { ...s, u: s.u.map((u) => ({ ...u })), used: s.used.slice(), vp: [s.vp[0], s.vp[1]] };
    if (m[0]! < 0) t.left = 0;
    else {
      const i = m[0]!, j = m[2]!; t.u[i]!.at = m[1]!; t.used.push(i); t.left--;
      if (j >= 0) {
        t.u[j]!.hp = Math.max(0, t.u[j]!.hp - hit(t, i, m[1]!, j));
        if (t.u[j]!.hp > 0 && t.u[j]!.k !== 2 && WAR.dist(m[1]!, t.u[j]!.at) === 1) t.u[i]!.hp--; // 살아남은 보병·기병은 1만큼 반격
      }
    }
    if (!power(t, 0) || !power(t, 1)) { t.win = power(t, 0) ? 0 : 1; return t; }
    const more = t.u.some((u, i) => u.hp > 0 && sideOf(i) === p && !t.used.includes(i));
    if (t.left && more) return t;
    t.vp[p] += holds(t, p);
    if (t.vp[p] >= GOAL) { t.win = p; return t; }
    if (t.tn >= TURNS) { const d = t.vp[0] - t.vp[1] || power(t, 0) - power(t, 1); t.win = d ? (d > 0 ? 0 : 1) : 2; return t; }
    t.tn++; t.turn = (1 - p) as Side; t.left = 2; t.used = [];
    return t;
  },
  score: (s) => [s.vp[0], s.vp[1]],
  hide: (s) => s, guess: (s) => s,
  value(s, p) {
    const map = MAPS[s.map]!, side = (q: Side) => {
      let v = s.vp[q] * 1.1 + power(s, q) * .5;
      for (let c = 0; c < WAR.n; c++) if (map[c] === '*') { let d = 9; s.u.forEach((u, i) => { if (u.hp > 0 && sideOf(i) === q) d = Math.min(d, WAR.dist(u.at, c)); }); v += d === 0 ? 1.8 : (8 - d) * .12; }
      return v;
    };
    return Math.max(.02, Math.min(.98, .5 + (side(p) - side((1 - p) as Side)) / 16));
  },
};
