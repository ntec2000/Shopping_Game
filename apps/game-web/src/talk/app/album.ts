/**
 * 사진첩: 앨범 하나가 초대한 사람만 들어오는 방 하나다. 사진은 방에 글로, 앨범 정보(윗 앨범, 누가 올릴 수 있는지)는 방 상태로 둔다.
 * 즐겨찾기와 보관은 사람마다 달라 내 계정 설정에만 적는다. 얼굴을 알아보거나 사진 내용을 분석하지 않는다.
 */
import type { TEvent } from '../kit/event.ts';

export const PHOTO = 'com.kkakkabatalk.photo', ALBUM_ROOM = 'com.kkakkabatalk.albumroom', PHOTO_MARKS = 'com.kkakkabatalk.photomarks';
export const PER_POST = 10, PICK_MAX = 50, MARK_MAX = 600, DEPTH = 3;
export interface Shot { url: string; ts: number; by: string; room: string; id: string; from: 'album' | 'story' | 'chat' }
const MXC = /^mxc:\/\/[\w.:-]+\/[\w-]+$/, obj = (v: unknown) => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {}, arr = (v: unknown) => Array.isArray(v) ? v : [];

/** 앨범 방의 글에서 지금 있는 사진. 지우기는 올린 사람이나 관리자가 적은 것만 따른다 */
export function shotsOf(room: string, evs: readonly TEvent[], boss: (user: string) => boolean): Shot[] {
  const out = new Map<string, Shot>();
  for (const e of [...evs].filter((x) => x.type === PHOTO && !x.redacted).sort((a, b) => a.origin_server_ts - b.origin_server_ts)) {
    const c = obj(e.content);
    for (const x of arr(c.items).slice(0, PER_POST)) { const i = obj(x), url = String(i.u), at = Number(i.d); if (MXC.test(url) && !out.has(url)) out.set(url, { url, ts: Number.isFinite(at) && at > 0 && at <= e.origin_server_ts ? at : e.origin_server_ts, by: e.sender, room, id: e.event_id, from: 'album' }); }
    for (const u of arr(c.del).slice(0, PICK_MAX)) { const s = out.get(String(u)); if (s && (s.by === e.sender || boss(e.sender))) out.delete(s.url); }
  }
  return [...out.values()].sort((a, b) => b.ts - a.ts);
}

/** 사진 파일에 적힌 찍은 때(기기 시각). 없으면 파일 날짜. 위치 정보는 읽지 않는다 */
export function takenAt(head: Uint8Array, fallback: number, now = Date.now()): number {
  let s = ''; for (const b of head.subarray(0, 131072)) s += b >= 48 && b <= 58 || b === 32 ? String.fromCharCode(b) : '.';
  const all = [...s.matchAll(/(?:19|20)\d\d:[01]\d:[0-3]\d [0-2]\d:[0-5]\d:[0-5]\d/g)].map((m) => { const [y, mo, d, h, mi, sec] = m[0].split(/[: ]/).map(Number); return new Date(y!, mo! - 1, d!, h!, mi!, sec!).getTime(); }).filter((t) => t > 0 && t <= now);
  return all.length ? Math.min(...all) : fallback > 0 && fallback <= now ? fallback : now; // 여러 개면 가장 이른 것이 찍은 때
}

/** 같은 사진이 여러 곳에 있으면 한 번만, 새것부터 */
export const oneEach = (shots: readonly Shot[]) => { const seen = new Set<string>(); return [...shots].sort((a, b) => b.ts - a.ts).filter((s) => !seen.has(s.url) && !!seen.add(s.url)); };
/** 지난 해들의 오늘 찍은 사진, 가까운 해부터 */
export function onThisDay(shots: readonly Shot[], now = Date.now()): { years: number; shots: Shot[] }[] {
  const t = new Date(now), by = new Map<number, Shot[]>();
  for (const s of shots) { const d = new Date(s.ts), n = t.getFullYear() - d.getFullYear(); if (n > 0 && d.getMonth() === t.getMonth() && d.getDate() === t.getDate()) by.set(n, [...by.get(n) ?? [], s]); }
  return [...by].sort((a, b) => a[0] - b[0]).map(([years, list]) => ({ years, shots: list }));
}
/** 달마다 묶기. 받은 차례를 지킨다 */
export function byMonth(shots: readonly Shot[]): { key: string; ts: number; shots: Shot[] }[] {
  const out: { key: string; ts: number; shots: Shot[] }[] = [];
  for (const s of shots) { const d = new Date(s.ts), key = `${d.getFullYear()}-${d.getMonth() + 1}`, last = out[out.length - 1]; if (last?.key === key) last.shots.push(s); else out.push({ key, ts: s.ts, shots: [s] }); }
  return out;
}

export interface AlbumRow { id: string; up: string }
/** 맨 위에서 이 앨범까지의 길. 윗 앨범이 안 보이거나 서로 물리면 거기서 멈춘다 */
export function trail(rows: readonly AlbumRow[], id: string): string[] {
  const by = new Map(rows.map((r) => [r.id, r])), out: string[] = [];
  for (let x = by.get(id); x && !out.includes(x.id); x = by.get(x.up)) out.unshift(x.id);
  return out;
}
/** 바로 아래 앨범. up이 빈 값이면 맨 위: 윗 앨범이 없거나 나에게 안 보이거나 서로 물린 것도 맨 위에 둔다 */
export const under = <T extends AlbumRow>(rows: readonly T[], up: string): T[] => {
  const loop = (r: T) => { const t = trail(rows, r.id), first = rows.find((x) => x.id === t[0]); return !!first?.up && t.includes(first.up); };
  return rows.filter((r) => up ? r.up === up && !loop(r) : !rows.some((x) => x.id === r.up) || loop(r));
};

export interface Marks { fav: string[]; put: string[] }
export const readMarks = (v: unknown): Marks => { const o = obj(v), l = (x: unknown) => [...new Set(arr(x).filter((u): u is string => typeof u === 'string' && MXC.test(u)))].slice(-MARK_MAX); return { fav: l(o.fav), put: l(o.put) }; };
/** 표시 켜고 끄기. 꽉 차면 오래된 표시가 말없이 사라지지 않게 알린다 */
export function mark(m: Marks, kind: keyof Marks, urls: readonly string[], on: boolean): Marks {
  const rest = m[kind].filter((u) => !urls.includes(u)), next = on ? [...rest, ...urls.filter((u) => MXC.test(u))] : rest;
  if (next.length > MARK_MAX) throw new RangeError('full');
  return { ...m, [kind]: next };
}
