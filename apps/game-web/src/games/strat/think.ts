/**
 * 네 게임이 같이 쓰는 컴퓨터 상대: 정보 집합 몬테카를로 나무 탐색(ISMCTS).
 * 내게 보이는 것(hide)만 받아, 숨은 것은 되풀이마다 새로 짐작해서(guess) 내다본다. 상대 패를 몰래 보지 않는다.
 */
import type { Base, Move, Rules, Side } from './core.ts';
export type Level = 0 | 1 | 2;
export const LOOKS = [30, 350, 1600]; // 내다보는 횟수: 쉬움, 보통, 어려움
interface Node { n: number; w: number; kids: Map<string, Node>; prior: Map<string, number> }
const node = (): Node => ({ n: 0, w: 0, kids: new Map(), prior: new Map() });
const WIDE = 18;

export function* search<S extends Base>(r: Rules<S>, view: S, looks: number, rnd: () => number = Math.random): Generator<void, Move> {
  const root = node(), all = r.moves(r.guess(view, rnd));
  if (all.length === 1) return all[0]!;
  for (let k = 0; k < looks; k++) {
    let s = r.guess(view, rnd), at = root; const path: [Node, Side][] = [];
    for (let deep = 0; s.win === -1 && deep < 14; deep++) {
      const p = s.turn, list = r.moves(s); if (!list.length) break;
      const rank = (m: Move, key: string) => { let v = at.prior.get(key); if (v === undefined) { const t = r.apply(s, m); v = t.win === -1 ? r.value(t, p) : t.win === 2 ? .5 : t.win === p ? 1 : 0; at.prior.set(key, v); } return v; };
      let best: Move = list[0]!, bk = '', bv = -1;
      const pool = list.map((m) => { const key = m.join(); return { m, key, pr: rank(m, key) }; });
      if (pool.length > WIDE) { pool.sort((a, b) => b.pr - a.pr); pool.length = WIDE; }
      for (const { m, key, pr } of pool) {
        const kid = at.kids.get(key), v = kid?.n ? (kid.w + pr * 2) / (kid.n + 2) + .35 * Math.sqrt(Math.log(at.n + 1) / kid.n) : pr + .4 + rnd() * .02;
        if (v > bv) { bv = v; best = m; bk = key; }
      }
      let kid = at.kids.get(bk); const fresh = !kid; if (!kid) at.kids.set(bk, kid = node());
      s = r.apply(s, best); path.push([kid, p]); at = kid;
      if (fresh) break;
    }
    const v0 = s.win === -1 ? r.value(s, 0) : s.win === 2 ? .5 : s.win === 0 ? 1 : 0;
    root.n++; for (const [x, p] of path) { x.n++; x.w += p ? 1 - v0 : v0; }
    if (k % 8 === 7) yield;
  }
  let key = '', top = -1; for (const [k, x] of root.kids) if (x.n > top) { top = x.n; key = k; }
  return key.split(',').map(Number);
}
/** 화면이 멈추지 않게 조금씩 나누어 생각한다 */
export async function think<S extends Base>(r: Rules<S>, s: S, level: Level, alive: () => boolean = () => true): Promise<Move | null> {
  const g = search(r, r.hide(s, s.turn), LOOKS[level]!), stop = performance.now() + 2500;
  let t = performance.now();
  for (;;) {
    const x = g.next(); if (x.done) return x.value;
    if (performance.now() - t > 12) { await new Promise((f) => setTimeout(f)); if (!alive()) return null; t = performance.now(); if (t > stop) { t = Infinity; } }
  }
}
