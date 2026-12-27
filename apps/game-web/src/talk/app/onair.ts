/** 공개 라이브 방송(화면 없음, 시험: test/onair.test.ts): 방송마다 공개 방 하나. 진행자가 2분마다 살아 있다고 적고, 소식이 끊긴 방송은 목록에서 뺀다 */
import { KINDS, type LiveKind } from '../p2p/live.ts';
export const ONAIR = 'com.kkakkabatalk.onair', AIR_BEAT = 120_000, AIR_LIFE = 300_000;
export interface Air { kind: LiveKind; auction: boolean; until: number; by: string }
const clean = (v: unknown, n: number) => typeof v === 'string' ? v.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, n) : '';
export const airTopic = (a: Omit<Air, 'until'>, now: number) => JSON.stringify({ k: a.kind, a: a.auction ? 1 : 0, u: Math.round((now + AIR_LIFE) / 1000), by: clean(a.by, 30) });
export function readAir(topic: unknown): Air | null {
  let x: Record<string, unknown>; try { x = JSON.parse(String(topic)) as Record<string, unknown>; } catch { return null; }
  return x && typeof x === 'object' && typeof x.k === 'string' && Object.hasOwn(KINDS, x.k) && Number.isInteger(x.u) ? { kind: x.k as LiveKind, auction: x.a === 1, until: Number(x.u) * 1000, by: clean(x.by, 30) } : null;
}
export interface AirCard extends Air { id: string; title: string; avatar: string; watching: number }
/** 서버가 준 공개 방 목록에서 지금 하고 있는 방송만, 보는 사람이 많은 차례로. 시계가 틀린 기기를 생각해 너무 먼 미래도 뺀다 */
export function airList(chunk: unknown, now: number): AirCard[] {
  const out: AirCard[] = [];
  for (const r of Array.isArray(chunk) ? chunk as Record<string, unknown>[] : []) {
    if (!r || r.room_type !== ONAIR || typeof r.room_id !== 'string') continue; const a = readAir(r.topic); if (!a || a.until < now || a.until > now + AIR_LIFE * 2) continue;
    out.push({ ...a, id: r.room_id, title: clean(r.name, 40) || KINDS[a.kind], avatar: typeof r.avatar_url === 'string' && r.avatar_url.startsWith('mxc://') ? r.avatar_url : '', watching: Math.max(0, (Number(r.num_joined_members) || 1) - 1) });
  }
  return out.sort((x, y) => y.watching - x.watching || y.until - x.until);
}
