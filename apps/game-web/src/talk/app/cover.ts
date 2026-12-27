/** 스토리 커버 자료와 통계 셈(화면 없이). 통계는 방에 있는 글·좋아요·댓글만 센다 */
import { bodyOf, relOf, type TEvent } from '../kit/event.ts';
import { ARTICLE, CLAP, claps } from './blog.ts';

const record = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const str = (v: unknown, max: number) => typeof v === 'string' ? v.slice(0, max) : '';
const commentsOf = (evs: readonly TEvent[], id: string) => evs.filter((x) => !x.redacted && x.type === 'm.room.message' && relOf(x).rel_type === 'm.thread' && relOf(x).event_id === id && typeof x.content.body === 'string');
export const COVER = 'com.kkakkabatalk.cover', INTRO_MAX = 2000;
export interface Cover { img: string; pos: number; ink: 'dark' | 'light'; intro: string; field: string }
export function readCover(v: unknown): Cover {
  const o = record(v), img = str(o.img, 300), pos = Number(o.pos);
  return { img: /^mxc:\/\/[\w.-]+\/[\w-]+$/.test(img) ? img : '', pos: Number.isFinite(pos) ? Math.min(100, Math.max(0, Math.round(pos))) : 50, ink: o.ink === 'light' ? 'light' : 'dark', intro: str(o.intro, INTRO_MAX), field: str(o.field, 20) };
}
/** 글마다 받은 좋아요·댓글. 댓글 달린 글(답글)은 빼고 글만 */
export function postStats(evs: readonly TEvent[]) {
  return evs.filter((e) => e.type === 'm.room.message' && !e.redacted && !relOf(e).rel_type && typeof e.content.body === 'string').map((e) => {
    const title = str(record(e.content[ARTICLE]).title, 100) || bodyOf(e).replace(/\s+/g, ' ').slice(0, 40);
    return { id: e.event_id, ts: e.origin_server_ts, title, likes: claps(evs, e.event_id).total, comments: commentsOf(evs, e.event_id).length };
  });
}
/** 날마다 받은 좋아요·댓글 수(최근 days일, 한국 날짜) */
export function daily(evs: readonly TEvent[], postIds: ReadonlySet<string>, days: number, now = Date.now()) {
  const day = (t: number) => Math.floor((t + 9 * 3_600_000) / 86_400_000), today = day(now), out = Array.from({ length: days }, () => 0);
  for (const e of evs) {
    const rel = relOf(e), hit = e.type === 'm.room.message' && rel.rel_type === 'm.thread' && postIds.has(str(rel.event_id, 512)) || !!record(e.content[CLAP]).post && postIds.has(str(record(e.content[CLAP]).post, 512));
    const i = days - 1 - (today - day(e.origin_server_ts)); if (hit && !e.redacted && i >= 0 && i < days) out[i]!++;
  }
  return out;
}

