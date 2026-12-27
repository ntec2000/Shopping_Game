/**
 * 스토리·미니홈·쓰레드 (Matrix 방으로 만든 개인 공간).
 * - 내 스토리 방: 나만 글을 쓰고(events_default 100) 친구만 초대해 읽는다. 사진 여러 장 + 글.
 * - 방명록 방: 친구가 글을 남기고, 주인은 지울 수 있다(redact 100).
 * - 쓰레드: 짧은 글(500자). 친구들의 스토리 방 글을 모아 최신순으로 보여 준다. 답글은 m.thread.
 * - 일촌: 둘이 함께 있는 방에 서로 이름을 붙이는 상태 이벤트. 두 사람 모두 붙여야 일촌이 된다.
 */
import { kitError } from './errors.ts';
import { bodyOf, relOf, type TEvent } from './event.ts';

export const STORY = 'com.kkakkabatalk.story', GUESTBOOK = 'com.kkakkabatalk.guestbook', ILCHON = 'com.kkakkabatalk.ilchon';
export const SHORT_MAX = 500;

export function storyRoom(me: string, friends: readonly string[]) {
  return { name: '내 스토리', preset: 'private_chat', visibility: 'private', invite: [...new Set(friends)].filter((f) => f !== me).slice(0, 300),
    creation_content: { [STORY]: true }, initial_state: [{ type: 'm.room.history_visibility', state_key: '', content: { history_visibility: 'shared' } as Record<string, unknown> }],
    power_level_content_override: { users: { [me]: 100 }, events_default: 100, invite: 100, redact: 100, state_default: 100,
      events: { 'm.reaction': 0 } } }; // 친구는 읽고 공감만
}
/** 전체 공개 스토리의 별칭. 가입한 회원 누구나 이 이름으로 찾아 들어와 읽는다 (방 목록에는 올리지 않음) */
export const storyAlias = (userId: string) => `#kkbstory.${userId.slice(1).split(':')[0]!.toLowerCase()}:${userId.split(':').slice(1).join(':')}`;
/** 전체 공개 스토리. 비밀 글은 따로 초대한 친구만 있는 storyRoom에 쓴다 */
export function publicStoryRoom(me: string) {
  const r = storyRoom(me, []);
  return { ...r, preset: 'public_chat', room_alias_name: storyAlias(me).slice(1).split(':')[0]!, initial_state: [...r.initial_state, { type: 'm.room.join_rules', state_key: '', content: { join_rule: 'public' } }] };
}
export function guestbookRoom(me: string, friends: readonly string[]) {
  return { name: '흔적 남기기', preset: 'private_chat', visibility: 'private', invite: [...new Set(friends)].filter((f) => f !== me).slice(0, 300), initial_state: [{ type: 'm.room.join_rules', state_key: '', content: { join_rule: 'public' } }], // 처음에는 회원 누구나(주인이 바꿀 수 있다). 방 목록에는 올리지 않는다
    creation_content: { [GUESTBOOK]: true }, power_level_content_override: { users: { [me]: 100 }, events_default: 0, invite: 100, redact: 100, state_default: 100 } };
}

export interface Photo { url: string; w?: number; h?: number; mimetype?: string }
export function storyPost(text: string, photos: readonly Photo[] = []) {
  const t = text.trim().slice(0, 2000);
  if (!t && !photos.length) throw kitError('required', '글이나 사진을 넣어 주세요');
  if (photos.length > 10) throw kitError('limit', '사진은 10장까지예요', { n: 10 });
  if (photos.some((p) => !p.url.startsWith('mxc://'))) throw kitError('uploadOnly', '올린 사진만 붙일 수 있어요');
  return { msgtype: 'm.text', body: t || `사진 ${photos.length}장`, [STORY]: { photos: photos.map((p) => ({ ...p })) } };
}
export function shortPost(text: string) {
  const t = text.trim();
  if (!t) throw kitError('required', '내용을 넣어 주세요');
  if ([...t].length > SHORT_MAX) throw kitError('tooLong', `${SHORT_MAX}자까지 쓸 수 있어요`, { n: SHORT_MAX });
  return { msgtype: 'm.text', body: t, [STORY]: { short: true } };
}

export interface FeedItem { roomId: string; id: string; sender: string; ts: number; text: string; photos: Photo[]; short: boolean; replies: number; likes: number }

/** 여러 스토리 방의 글을 모아 최신순 (방 주인 글만, 지운 글 제외) */
export function feed(rooms: readonly { roomId: string; owner: string; events: readonly TEvent[] }[], limit = 50): FeedItem[] {
  const out: FeedItem[] = [];
  for (const r of rooms) {
    const items = new Map<string, FeedItem>();
    for (const e of r.events) {
      const s = e.content[STORY] as { photos?: Photo[]; short?: boolean } | undefined;
      if (e.type !== 'm.room.message' || e.redacted || e.sender !== r.owner || !s || relOf(e).rel_type) continue;
      items.set(e.event_id, { roomId: r.roomId, id: e.event_id, sender: e.sender, ts: e.origin_server_ts, text: bodyOf(e),
        photos: (Array.isArray(s.photos) ? s.photos : []).filter((p) => typeof p?.url === 'string' && p.url.startsWith('mxc://')), short: !!s.short, replies: 0, likes: 0 });
    }
    const liked = new Set<string>();
    for (const e of r.events) {
      const rel = relOf(e), it = !e.redacted && rel.event_id ? items.get(rel.event_id) : undefined;
      if (!it) continue;
      if (rel.rel_type === 'm.thread') it.replies++;
      if (e.type === 'm.reaction' && rel.key !== 'repost' && !liked.has(`${it.id}|${e.sender}`)) { liked.add(`${it.id}|${e.sender}`); it.likes++; }
    }
    out.push(...items.values());
  }
  return out.sort((a, b) => b.ts - a.ts).slice(0, limit);
}

/** 일촌 이름 붙이기 (두 사람 방에 보내는 상태 이벤트) */
export function ilchonName(me: string, name: string) {
  const n = name.trim().slice(0, 12);
  if (!n) throw kitError('required', '일촌명을 넣어 주세요');
  return { type: ILCHON, state_key: me, content: { name: n } };
}
/** 방의 일촌 상태: 두 사람 모두 이름을 붙였으면 일촌 */
export function ilchon(state: readonly { state_key: string; content: Record<string, unknown> }[], me: string, friend: string) {
  const name = (who: string) => { const s = state.find((x) => x.state_key === who); return typeof s?.content.name === 'string' && s.content.name ? s.content.name : null; };
  const mine = name(me), theirs = name(friend);
  return { mine, theirs, status: mine && theirs ? 'ilchon' as const : mine ? 'asked' as const : theirs ? 'asked-me' as const : 'none' as const };
}
