/** 시험용 자동 선수: 사람처럼 규칙 안에서만 둔다. skill이 클수록 조심스럽다 */
import { Candle, CANDLE, Cross, CROSS, Juice, JUICE, Pop, Tiles, type Log, type Sim } from '../src/games/mini/rules.ts';

/** 주스 풀이: 깊이 우선 */
export function solveJuice(cups: number[][], limit = 60000): number[] | null {
  const seen = new Set<string>(); let left = limit;
  const go = (c: number[][], path: number[]): number[] | null => {
    if (c.every((x) => !x.length || (x.length === JUICE.cap && x.every((v) => v === x[0])))) return path;
    const key = c.map((x) => x.join('')).sort().join('|'); if (seen.has(key) || --left < 0) return null; seen.add(key);
    for (let a = 0; a < c.length; a++) {
      const A = c[a]!; if (!A.length || (A.length === JUICE.cap && A.every((v) => v === A[0]))) continue;
      let empty = false;
      for (let b = 0; b < c.length; b++) {
        const B = c[b]!; if (a === b || B.length === JUICE.cap || (B.length ? B[B.length - 1] !== A[A.length - 1] : empty || A.every((v) => v === A[0]))) continue;
        if (!B.length) empty = true;
        const n = c.map((x) => x.slice()), k = A[A.length - 1]!; while (n[a]!.length && n[a]![n[a]!.length - 1] === k && n[b]!.length < JUICE.cap) n[b]!.push(n[a]!.pop()!);
        const r = go(n, [...path, a * 10 + b]); if (r) return r;
      }
    }
    return null;
  };
  return go(cups.map((x) => x.slice()), []);
}

export function bot(sim: Sim, skill = 4): { log: Log; end: number; sim: Sim } {
  const log: Log = []; let t = 0, plan: number[] | null = null;
  const every = sim instanceof Cross ? 9 : sim instanceof Candle ? 10 : 30;
  while (!sim.over) {
    sim.step(++t); if (sim.over || t % every) continue;
    let a = -1;
    if (sim instanceof Cross) {
      const safe = (x: number, y: number) => { const o = [sim.x, sim.y]; sim.x = x; sim.y = y; let ok = true; for (let d = 0; d < 6 + skill; d++) if (sim.hit(t + d)) ok = false; [sim.x, sim.y] = o as [number, number]; return ok; };
      const up = !sim.rows[sim.y + 1]!.trees.includes(sim.x);
      if (up && (sim.y + 1 === CROSS.goal || safe(sim.x, sim.y + 1))) a = 0; else if (!safe(sim.x, sim.y) || !up) a = sim.x > 0 && (sim.x > 4 || !up && sim.x % 2) ? 2 : 3;
    } else if (sim instanceof Candle) {
      if (sim.land || t < sim.from) continue;
      let ang = sim.ang; for (let d = 1; d <= CANDLE.fly; d++) ang += sim.speed(t + d);
      const at = (((900 - ang) % 3600) + 3600) % 3600;
      if (sim.put.every((p) => { const d = (((p - at) % 3600) + 3600) % 3600; return Math.min(d, 3600 - d) >= CANDLE.near + (skill - 3) * 3; })) a = 0;
    } else if (sim instanceof Pop) { // 가장 작은 묶음부터(skill이 홀수면 가장 큰 것부터)
      let best = 0; sim.b.forEach((_, i) => { const n = sim.group(i).length; if (n > 1 && (!best || (skill % 2 ? n > best : n < best))) { best = n; a = i; } });
    } else if (sim instanceof Juice) {
      plan ??= solveJuice(sim.cups); if (!plan) { if (sim.extra) break; a = JUICE.extra; } else a = plan.shift()!;
    } else if (sim instanceof Tiles) { const h = sim.hint(); if (!h) break; a = h[0] * 100 + h[1]; }
    if (a >= 0 && sim.act(t, a)) log.push([t, a]);
  }
  return { log, end: t, sim };
}
