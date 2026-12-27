/** 화투 전적(화면 없음). 서버(Hwatu.php)와 같은 방법으로 센다. 서버가 없을 때만 이 기기의 기록을 쓴다 */
import { settleKoi, yaku, type Koi } from './koikoi-rules.ts';
import { settle, tally, type Game } from './gostop-rules.ts';

export type HwatuId = 'matgo' | 'gostop' | 'koikoi';
export interface Stat { plays: number; wins: number; draws: number; streak: number; bestStreak: number; best: number; /** 이길 때 난 모양 → 횟수 */ marks: Record<string, number>; /** 최근 판에서 얻거나 잃은 점수(0은 무승부) */ recent: number[] }
export interface Result { winner: number; points: number; marks: string[] }
export const noStat = (): Stat => ({ plays: 0, wins: 0, draws: 0, streak: 0, bestStreak: 0, best: 0, marks: {}, recent: [] });

/** 끝난 고스톱 판에서 내(0번 자리) 점수와 이긴 모양 */
export function gostopResult(g: Game): Result {
  const winner = g.winner ?? -1, r = settle(g); if (winner < 0) return { winner, points: 0, marks: [] };
  const s = g.seats[winner]!, t = tally(s.pile), marks = g.why ? [g.why === 'chongtong' ? '총통' : '뻑 세 번'] : [...t.lines.map(([n]) => n), ...(s.go ? ['고'] : []), ...(s.shake ? ['흔들기'] : []), ...(t.animals >= 7 ? ['멍박'] : []), ...r.losses.flatMap((l) => l.marks)];
  return { winner, points: winner === 0 ? r.losses.reduce((n, l) => n + l.points, 0) : 0 - (r.losses.find((l) => l.seat === 0)?.points ?? 0), marks: [...new Set(marks)] };
}
export function koiResult(g: Koi): Result {
  const winner = g.winner ?? -1; if (winner < 0) return { winner, points: 0, marks: [] };
  const w = winner as 0 | 1, { points } = settleKoi(g); return { winner, points: w ? -points : points, marks: g.dealt ? [g.dealt] : [...yaku(g.piles[w]).map(([n]) => n), ...(g.koi[w] ? ['코이코이'] : [])] };
}
export function addResult(s: Stat, r: Result): Stat {
  const won = r.winner === 0, draw = r.winner < 0, streak = won ? s.streak + 1 : draw ? s.streak : 0, marks = { ...s.marks }; if (won) for (const m of r.marks) marks[m] = (marks[m] ?? 0) + 1;
  return { plays: s.plays + 1, wins: s.wins + Number(won), draws: s.draws + Number(draw), streak, bestStreak: Math.max(s.bestStreak, streak), best: Math.max(s.best, r.points), marks, recent: [r.points, ...s.recent].slice(0, 10) };
}
const count = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : 0;
/** 서버나 저장소에서 온 값을 그대로 믿지 않는다 */
export function readStat(v: unknown): Stat {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, marks = o.marks && typeof o.marks === 'object' ? Object.entries(o.marks).filter(([, n]) => count(n) > 0) as [string, number][] : [];
  return { plays: count(o.plays), wins: count(o.wins), draws: count(o.draws), streak: count(o.streak), bestStreak: count(o.bestStreak), best: count(o.best), marks: Object.fromEntries(marks), recent: Array.isArray(o.recent) ? o.recent.filter((n): n is number => Number.isSafeInteger(n)).slice(0, 10) : [] };
}
