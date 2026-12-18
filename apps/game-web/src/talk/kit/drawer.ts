/**
 * 채팅방 서랍(사진·동영상·파일·링크 모아 보기)과 방 안 검색. 지운 메시지와 수정 이벤트는 뺀다.
 * 검색은 대소문자·띄어쓰기 차이를 무시하고, 수정된 메시지는 고친 글로 찾는다.
 */
import { applyEdits, isEdit } from './edit.ts';
import { bodyOf, type TEvent } from './event.ts';

export type DrawerKind = 'photo' | 'video' | 'file' | 'link';
export interface DrawerItem { kind: DrawerKind; eventId: string; sender: string; ts: number; name: string; url: string; size?: number }

const LINK = /\bhttps?:\/\/[^\s<>"')]+/gi;

export function drawer(events: readonly TEvent[]): Record<DrawerKind, DrawerItem[]> {
  const out: Record<DrawerKind, DrawerItem[]> = { photo: [], video: [], file: [], link: [] };
  const shown = applyEdits(events);
  for (const e of events) {
    if (e.type !== 'm.room.message' || e.redacted || isEdit(e)) continue;
    const c = e.content, base = { eventId: e.event_id, sender: e.sender, ts: e.origin_server_ts };
    const info = (c.info ?? {}) as { size?: number };
    const url = typeof c.url === 'string' ? c.url : typeof (c.file as { url?: unknown } | undefined)?.url === 'string' ? (c.file as { url: string }).url : '';
    const kind = c.msgtype === 'm.image' ? 'photo' : c.msgtype === 'm.video' ? 'video' : c.msgtype === 'm.file' || c.msgtype === 'm.audio' ? 'file' : null;
    if (kind && url) out[kind].push({ kind, ...base, name: bodyOf(e) || '첨부', url, size: typeof info.size === 'number' ? info.size : undefined });
    if (c.msgtype === 'm.text') {
      const seen = new Set<string>();
      for (const m of (shown.get(e.event_id)?.body ?? bodyOf(e)).matchAll(LINK)) {
        const u = m[0].replace(/[.,!?]+$/, '');
        if (!seen.has(u)) { seen.add(u); out.link.push({ kind: 'link', ...base, name: u, url: u }); }
      }
    }
  }
  for (const k of Object.keys(out) as DrawerKind[]) out[k].sort((a, b) => b.ts - a.ts);
  return out;
}

const norm = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s+/g, '');

export interface Hit { eventId: string; sender: string; ts: number; snippet: string }

/** 최신순 검색 결과 (최대 limit개). snippet은 찾은 곳 앞뒤 일부 */
export function search(events: readonly TEvent[], query: string, limit = 50): Hit[] {
  const q = norm(query);
  if (q.length < 1) return [];
  const shown = applyEdits(events), hits: Hit[] = [];
  for (let i = events.length - 1; i >= 0 && hits.length < limit; i--) {
    const e = events[i]!;
    if (e.type !== 'm.room.message' || e.redacted || isEdit(e) || e.content.msgtype !== 'm.text') continue;
    const body = shown.get(e.event_id)?.body ?? bodyOf(e);
    if (!norm(body).includes(q)) continue;
    const at = body.toLowerCase().indexOf(query.trim().toLowerCase());
    const from = Math.max(0, at - 12);
    hits.push({ eventId: e.event_id, sender: e.sender, ts: e.origin_server_ts, snippet: (from > 0 ? '…' : '') + body.slice(from, from + 40).replace(/\s+/g, ' ') + (body.length > from + 40 ? '…' : '') });
  }
  return hits;
}
