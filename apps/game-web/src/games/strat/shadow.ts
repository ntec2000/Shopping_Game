/** 그림자 추적(비대칭 정보): 탐정 둘과 보이지 않는 그림자. 그림자는 무엇을 타고 갔는지만 남기고, 정해진 때에만 모습을 보인다 */
import { dice, type Base, type Move, type Rules } from './core.ts';
/** 동네 지도 30곳(5칸×6줄, 자리만 조금씩 틀었다) */
export const SPOTS: [number, number][] = [
  [6, 5], [28, 3], [51, 6], [74, 3], [95, 7], [4, 22], [27, 20], [49, 24], [72, 20], [96, 25], [7, 41], [30, 39], [52, 42], [76, 40], [94, 43],
  [4, 59], [26, 58], [48, 61], [73, 58], [97, 61], [7, 78], [29, 77], [53, 79], [75, 77], [95, 80], [5, 95], [28, 97], [51, 95], [73, 97], [95, 95]];
export const WALK: [number, number][] = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [2, 7], [4, 9], [5, 6], [6, 7], [8, 9], [1, 6], [3, 8], [5, 10], [7, 12], [8, 13], [10, 11], [11, 12], [13, 14], [9, 14], [6, 11],
  [10, 15], [11, 16], [12, 17], [13, 18], [14, 19], [16, 17], [17, 18], [15, 20], [16, 21], [18, 23], [19, 24], [20, 21], [22, 23], [23, 24], [17, 22], [20, 25], [21, 26], [22, 27], [24, 29], [25, 26], [26, 27], [27, 28], [28, 29], [12, 13]];
export const BUS: [number, number][] = [[0, 11], [11, 22], [22, 29], [4, 13], [13, 21], [21, 25], [2, 8], [8, 19], [15, 6], [6, 3], [17, 28], [5, 16], [16, 24]];
const link = (e: [number, number][]) => SPOTS.map((_, i) => e.flatMap(([a, b]) => (a === i ? [b] : b === i ? [a] : [])).sort((a, b) => a - b));
/** ROAD[0] 걷기, ROAD[1] 버스 */
export const ROAD = [link(WALK), link(BUS)];
const FAR = SPOTS.map((_, a) => { const d = SPOTS.map(() => 99), q = [a]; d[a] = 0; while (q.length) { const c = q.shift()!; for (const n of [...ROAD[0]![c]!, ...ROAD[1]![c]!]) if (d[n] === 99) { d[n] = d[c]! + 1; q.push(n); } } return d; });
export const NIGHTS = 8, SHOW = [3, 6], START = [2, 9, 10, 19, 22, 25], TEAM = [7, 28];
/** 0번 편은 탐정, 1번 편은 그림자. seen: 그림자가 있을 수 있는 곳. trail: [탄 것(-1 모름), 보인 곳(-1 안 보임)] */
export interface Shadow extends Base { night: number; team: number[]; who: number; ghost: number; hush: number; seen: number[]; trail: [number, number][] }
export const shadow: Rules<Shadow> = {
  id: 'bgshadow',
  setup: (seed) => ({ turn: 1, win: -1, night: 1, team: TEAM.slice(), who: 0, ghost: START[dice(seed)(START.length)]!, hush: 3, seen: START.slice(), trail: [] }),
  /** 그림자 [갈 곳, 탈것, 몰래 1], 탐정 [갈 곳, 탈것] 또는 제자리 [지금 곳, -1] */
  moves(s) {
    const out: Move[] = [], at = s.turn ? s.ghost : s.team[s.who]!;
    for (const by of [0, 1]) for (const n of ROAD[by]![at]!) if (!s.team.includes(n)) { if (s.turn) { out.push([n, by, 0]); if (s.hush) out.push([n, by, 1]); } else out.push([n, by]); }
    if (!s.turn) out.push([at, -1]);
    return out;
  },
  apply(s, m) {
    const t: Shadow = { ...s, team: s.team.slice(), trail: s.trail.slice() };
    if (s.turn) {
      const by = m[2] ? [0, 1] : [m[1]!], show = SHOW.includes(s.night);
      t.ghost = m[0]!; if (m[2]) t.hush--;
      t.seen = show ? [t.ghost] : [...new Set(s.seen.flatMap((c) => by.flatMap((b) => ROAD[b]![c]!)))].filter((c) => !s.team.includes(c)).sort((a, b) => a - b);
      t.trail.push([m[2] ? -1 : m[1]!, show ? t.ghost : -1]); t.turn = 0; t.who = 0;
      return t;
    }
    t.team[s.who] = m[0]!; t.seen = s.seen.filter((c) => c !== m[0]);
    if (m[0] === s.ghost) { t.win = 0; return t; }
    if (s.who < TEAM.length - 1) { t.who++; return t; }
    if (s.night >= NIGHTS) { t.win = 1; return t; }
    t.night++; t.turn = 1; t.who = 0;
    if (!shadow.moves(t).length) t.win = 0; // 갈 곳이 없으면 잡힌 것
    return t;
  },
  score: (s) => [s.win === 0 ? 1 : 0, s.win === 1 ? 1 : 0],
  hide: (s, me) => (me === 0 && s.win === -1 ? { ...s, ghost: -1 } : s),
  guess: (s, rnd) => (s.ghost >= 0 ? s : { ...s, ghost: s.seen[Math.floor(rnd() * s.seen.length)]! }),
  value(s, p) {
    const d = s.team.map((c) => FAR[c]![s.ghost]!).sort((a, b) => a - b), ghost = .2 + d[0]! * .1 + d[1]! * .06 + Math.log2(1 + s.seen.length) * .05 + s.night * .01;
    const v = Math.max(.03, Math.min(.97, ghost)); return p ? v : 1 - v;
  },
};
