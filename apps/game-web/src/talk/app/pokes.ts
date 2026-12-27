/** 콕 찌르기 셈 (화면 없음, 시험: test/pokes.test.ts). 서버 문지기(kkb_gate.py)와 같은 규칙을 화면에서도 먼저 알려 준다 */
import { NUDGE } from '../kit/world.ts';
export interface Poke { id: string; from: string; to: string; ts: number }
export const POKE_GAP = 3_600_000, WEEK = 7 * 86_400_000;
interface Said { id: string; sender: string; ts: number; deleted?: boolean; content?: Record<string, unknown> | undefined }
export function pokesIn(msgs: readonly Said[]): Poke[] {
  return msgs.flatMap((m) => { const v = m.deleted ? null : m.content?.[NUDGE] as { to?: unknown } | null | undefined; return v && typeof v === 'object' && typeof v.to === 'string' && v.to !== m.sender ? [{ id: m.id, from: m.sender, to: v.to, ts: m.ts }] : []; });
}
const facing = (a: Poke, b: Poke) => a.from === b.to && a.to === b.from;
/** 일주일 안에 맞받아 찔렀나 */
export const answered = (all: readonly Poke[], p: Poke) => all.some((q) => facing(q, p) && q.ts > p.ts && q.ts - p.ts < WEEK);
/** 이 콕이 앞선 콕에 대한 답인가 (서로 찌름) */
export const mutual = (all: readonly Poke[], p: Poke) => all.some((q) => facing(q, p) && q.ts < p.ts && p.ts - q.ts < WEEK);
/** 다시 찌를 수 있을 때까지 남은 시간. 상대가 맞받아 찔렀으면 바로 된다 */
export function pokeWait(all: readonly Poke[], me: string, to: string, now: number): number {
  const last = Math.max(0, ...all.filter((p) => p.from === me && p.to === to).map((p) => p.ts)); return !last || all.some((p) => p.from === to && p.to === me && p.ts > last) ? 0 : Math.max(0, last + POKE_GAP - now);
}
/** 받지 않기로 한 것 */
export interface PokeOff { all: boolean; off: string[] }
export function readOff(v: unknown): PokeOff { const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>; return { all: x.all === true, off: Array.isArray(x.off) ? x.off.filter((u): u is string => typeof u === 'string').slice(0, 500) : [] }; }
