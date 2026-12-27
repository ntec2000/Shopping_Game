/** 커뮤니티 게시판 목록의 규칙(화면 없음, 시험은 test/forum.test.ts): 주제, 추천 수, 정렬, 거르기 */
import { relOf, type TEvent } from '../kit/event.ts';
import { DOWN, sortHot, UP } from './community2.ts';

/** 공개 게시판의 주제. 글의 꼬리표로 저장해 꼬리표 검색과 함께 쓴다 */
export const TOPICS: readonly string[] = ['유머', '감동', '정보', '생활', '건강', '음식', '동물', '여행', '영화', '음악', '연예', '만화', '스포츠', '게임', '자동차', '역사', 'AI', '경제', '부동산', '순위', '육아', '취미', '추억', '기타'];
export interface Item { id: string; ts: number; title: string; text: string; topic: string; tags: readonly string[]; sender: string; up: number; comments: number; views?: number; photo: boolean; video: boolean; mine: boolean; friend: boolean; read: boolean; /** 2 필독, 1 공지, 0 일반 글 */ pin: 0 | 1 | 2; /** 글쓴이가 켠 성격 유형 */ t16?: string }
export type Order = 'new' | 'up' | 'talk' | 'view';
export interface Sieve { tab: 'all' | 'hot' | 'sub'; topic: string; order: Order; q: string; subs: readonly string[]; photo: boolean; video: boolean; mine: boolean; unread: boolean; hideNotice: boolean; t16: string }
export const SIEVE: Sieve = { tab: 'all', topic: '', order: 'new', q: '', subs: [], photo: false, video: false, mine: false, unread: false, hideNotice: false, t16: '' };

/** 글과 댓글의 추천·반대. 한 사람 한 번이고, 하트 같은 공감도 추천 한 번으로 센다. 반대를 누른 사람은 추천에서 빠진다 */
export function tally(evs: readonly TEvent[], me: string) {
  const by = new Map<string, { up: Set<string>; down: Set<string>; mine: { id: string; key: string }[] }>();
  for (const e of evs) {
    const r = relOf(e); if (e.type !== 'm.reaction' || e.redacted || r.rel_type !== 'm.annotation' || !r.event_id || !r.key || r.key === 'repost') continue;
    const t = by.get(r.event_id) ?? by.set(r.event_id, { up: new Set(), down: new Set(), mine: [] }).get(r.event_id)!;
    (r.key === DOWN ? t.down : t.up).add(e.sender); if (e.sender === me && (r.key === UP || r.key === DOWN)) t.mine.push({ id: e.event_id, key: r.key });
  }
  return (id: string) => { const t = by.get(id); return { up: t ? [...t.up].filter((u) => !t.down.has(u)).length : 0, down: t?.down.size ?? 0, voted: t?.down.has(me) ? DOWN : t?.up.has(me) ? UP : '', mine: t?.mine ?? [] }; };
}
const WEEK = 7 * 86_400_000;
/** 공지는 맨 위에 따로. 인기글은 이레 안의 글 가운데 추천이나 댓글을 받은 것 */
export function sift(items: readonly Item[], s: Sieve, now: number): { notices: Item[]; posts: Item[] } {
  const q = s.q.trim().toLowerCase(), notices = s.hideNotice || q || s.tab === 'sub' ? [] : items.filter((x) => x.pin).sort((a, b) => b.pin - a.pin || b.ts - a.ts);
  const posts = items.filter((x) => (!x.pin || !notices.length) && (!s.topic || x.tags.includes(s.topic)) && (!s.t16 || x.t16 === s.t16) && (!q || `${x.title} ${x.text}`.toLowerCase().includes(q)) && (!s.photo || x.photo) && (!s.video || x.video) && (!s.mine || x.mine) && (!s.unread || !x.read)
    && (s.tab !== 'hot' || now - x.ts < WEEK && x.up + x.comments > 0) && (s.tab !== 'sub' || x.friend || x.tags.some((t) => s.subs.includes(t))));
  if (s.tab === 'hot') return { notices, posts: sortHot(posts, new Map(posts.map((x) => [x.id, { score: x.up * 2 + x.comments }]))) };
  const by: Record<Order, (x: Item) => number> = { new: (x) => x.ts, up: (x) => x.up, talk: (x) => x.comments, view: (x) => x.views ?? 0 };
  return { notices, posts: posts.sort((a, b) => by[s.order](b) - by[s.order](a) || b.ts - a.ts) };
}
const p2 = (n: number) => String(n).padStart(2, '0');
/** 한 시간 안은 몇 분 전, 오늘은 시각, 올해는 월-일 */
export function shortTime(ts: number, now: number, ago: (min: number) => string): string {
  const d = new Date(ts), n = new Date(now); if (now - ts < 3_600_000) return ago(Math.max(0, Math.floor((now - ts) / 60_000)));
  if (d.toDateString() === n.toDateString()) return `${p2(d.getHours())}:${p2(d.getMinutes())}`;
  return `${d.getFullYear() === n.getFullYear() ? '' : `${d.getFullYear()}-`}${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}
export const readSubs = (v: unknown): string[] => { const l = (v as { subs?: unknown } | undefined)?.subs; return Array.isArray(l) ? [...new Set(l.filter((x): x is string => typeof x === 'string' && !!x && x.length <= 16))].slice(0, 50) : []; };
