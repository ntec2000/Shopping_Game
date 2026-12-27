import { feed, type FeedItem } from './kit/feed.ts';
import type { TEvent } from './kit/event.ts';
import { FILES, readFiles } from './app/club3.ts';

/** 스토리 줄 계산: 최근 24시간에 올린 글이 있는 사람과, 내가 아직 안 본 글이 있는지 */
export const SEEN = 'com.kkakkabatalk.story_seen', DAY = 86_400_000;
export interface Slide { item: FeedItem; photo?: string; video?: { url: string; type: string } }
/** 글 하나에서 넘겨 볼 장면: 사진, 그다음 파일로 붙인 사진과 영상. 아무것도 없으면 글만 */
export function slidesOf(item: FeedItem, content: Record<string, unknown> | undefined): Slide[] {
  const files = readFiles(content?.[FILES]), out: Slide[] = item.photos.map((p) => ({ item, photo: p.url }));
  for (const f of files) if (/^video\/(mp4|webm|quicktime)$/.test(f.type)) out.push({ item, video: { url: f.url, type: f.type } }); else if (/^image\/(jpeg|png|webp|gif)$/.test(f.type)) out.push({ item, photo: f.url });
  return out.length ? out.slice(0, 10) : [{ item }];
}
export interface Ring { owner: string; slides: Slide[]; fresh: number }

export function readSeen(v: unknown, now: number): Record<string, number> {
  const at = (v as { at?: unknown } | undefined)?.at;
  return Object.fromEntries(Object.entries(at && typeof at === 'object' ? at : {}).filter((x): x is [string, number] => Number.isSafeInteger(x[1]) && x[1] > now - DAY && x[1] <= now + 60_000));
}
/** 안 본 글이 있는 사람 먼저, 그다음 다 본 사람. 안에서는 새 글 순. 한 사람의 글은 오래된 것부터 넘긴다 */
export function rings(rooms: readonly { roomId: string; owner: string; events: readonly TEvent[] }[], seen: Record<string, number>, now: number): Ring[] {
  const by = new Map<string, FeedItem[]>(), raw = new Map(rooms.flatMap((r) => r.events.map((e) => [e.event_id, e.content] as const)));
  for (const it of feed(rooms, 1000)) if (it.ts > now - DAY) by.set(it.sender, [it, ...by.get(it.sender) ?? []]);
  return [...by].map(([owner, items]) => ({ owner, slides: items.flatMap((item) => slidesOf(item, raw.get(item.id))), fresh: items.filter((x) => x.ts > (seen[owner] ?? 0)).length }))
    .sort((a, b) => Number(b.fresh > 0) - Number(a.fresh > 0) || b.slides.at(-1)!.item.ts - a.slides.at(-1)!.item.ts);
}
/** 오늘 글이 없는 사람: 지난 사진과 영상을 새것부터 열 장. 다 본 것으로 친다 */
export function pastRing(room: { roomId: string; owner: string; events: readonly TEvent[] }): Ring | null {
  const raw = new Map(room.events.map((e) => [e.event_id, e.content] as const)), slides = feed([room], 60).filter((x) => x.sender === room.owner).sort((a, b) => b.ts - a.ts).flatMap((item) => slidesOf(item, raw.get(item.id))).filter((s) => s.photo || s.video).slice(0, 10);
  return slides.length ? { owner: room.owner, slides, fresh: 0 } : null;
}
/** 안 본 첫 글의 자리. 다 봤으면 처음부터 */
export const startAt = (r: Ring, seen: Record<string, number>) => Math.max(0, r.slides.findIndex((s) => s.item.ts > (seen[r.owner] ?? 0)));
