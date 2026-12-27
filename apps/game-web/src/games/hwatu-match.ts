/** 화투 한 판의 시작·이어하기·마침. 섞기와 승패는 서버(/v1/hwatu)가 맡고, 서버가 없으면 이 기기에서만 한다 */
import { api } from '../api/index.ts';
import { ApiFailure } from '../api/types.ts';
import { shuffle } from './kit.ts';
import { addResult, noStat, readStat, type HwatuId, type Result, type Stat } from './hwatu-stat.ts';
import type { Level, Step } from './gostop-rules.ts';

export interface Match { /** 서버 판 번호. 없으면 이 기기만의 판 */ id: string | null; deck: number[]; first: number; mult: number; level: Level; steps: Step[] }
interface Kept { match: Match | null; stat: Stat; first: number; mult: number; level: Level }
const KEY = (g: HwatuId) => `kkb-hwatu-${g}`;
const int = (v: unknown, max: number, or: number) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max ? v as number : or;
const isStep = (s: unknown) => s === 0 || s === 1 || (Array.isArray(s) && s.length === 4 && s.every((n) => Number.isInteger(n) && n >= -1 && n < 48));
const levelOf = (v: unknown): Level => v === 1 ? 1 : 2;
export function readMatch(v: unknown): Match | null {
  const o = v as Partial<Match> | null; if (!o || typeof o !== 'object' || !Array.isArray(o.deck) || !Array.isArray(o.steps) || !o.steps.every(isStep)) return null;
  if (o.deck.length !== 48 || new Set(o.deck).size !== 48 || o.deck.some((n) => !Number.isInteger(n) || n < 0 || n > 47)) return null;
  return { id: typeof o.id === 'string' && /^[0-9a-f]{32}$/.test(o.id) ? o.id : null, deck: o.deck, steps: o.steps, first: int(o.first, 2, 0), mult: int(o.mult, 8, 1) || 1, level: levelOf(o.level) };
}
export function kept(g: HwatuId): Kept {
  let o: Record<string, unknown> = {}; try { o = JSON.parse(localStorage.getItem(KEY(g)) ?? '{}') ?? {}; } catch { /* 처음부터 */ }
  return { match: readMatch(o.match), stat: readStat(o.stat), first: int(o.first, 2, 0), mult: int(o.mult, 8, 1) || 1, level: levelOf(o.level) };
}
const keep = (g: HwatuId, part: Partial<Kept>) => { try { localStorage.setItem(KEY(g), JSON.stringify({ ...kept(g), ...part })); } catch { /* 저장하지 못해도 게임은 계속한다 */ } };
export const saveMatch = (g: HwatuId, match: Match) => keep(g, { match, level: match.level });

/** 서버에 화투 기능이 없으면(404·꺼짐) 다시 묻지 않는다 */
let absent = api.mode === 'mock';
const ask = async <T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T | null> => {
  if (absent) return null;
  try { return await api.raw<T>(method, path, body); } catch (e) { if (e instanceof ApiFailure && [404, 501].includes(e.status)) absent = true; return null; }
};
/** bad: 바닥에 같은 달이 네 장이라 다시 섞어야 하는가 */
export async function newMatch(g: HwatuId, level: Level, bad: (m: Match) => boolean): Promise<Match> {
  const r = await ask<Match>('POST', `/v1/hwatu/${g}`, { level }), k = kept(g), got = r && readMatch({ ...r, steps: [] }); if (got?.id) { saveMatch(g, got); return got; }
  let m: Match; do m = { id: null, deck: shuffle(Array.from({ length: 48 }, (_, i) => i)), first: Math.min(k.first, g === 'gostop' ? 2 : 1), mult: k.mult, level, steps: [] }; while (bad(m));
  saveMatch(g, m); return m;
}
export async function loadStat(g: HwatuId): Promise<Stat> { const r = await ask<{ stats?: Record<string, unknown> }>('GET', '/v1/hwatu'); return r ? readStat(r.stats?.[g]) : kept(g).stat; }
/** 끝난 판을 적는다. 서버 판은 서버가 다시 두어 정한다. 연결이 끊겼으면 null이고, 다음에 열 때 다시 보낸다 */
export async function endMatch(g: HwatuId, m: Match, r: Result): Promise<Stat | null> {
  if (m.id) {
    try { const s = await api.raw<{ stats: unknown }>('POST', `/v1/hwatu/${g}/${m.id}/finish`, { steps: m.steps }); if (kept(g).match?.id === m.id) keep(g, { match: null }); return readStat(s.stats); }
    catch (e) { if (e instanceof ApiFailure && [404, 409, 422].includes(e.status) && kept(g).match?.id === m.id) keep(g, { match: null }); return null; }
  }
  const stat = addResult(kept(g).stat ?? noStat(), r), draw = r.winner < 0;
  keep(g, { match: null, stat, first: draw ? m.first : r.winner, mult: draw && g !== 'koikoi' ? Math.min(8, m.mult * 2) : 1 }); return stat;
}
