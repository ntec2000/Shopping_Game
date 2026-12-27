/**
 * 밴드식 커뮤니티. Matrix 스페이스(m.space) 하나에 게시판·채팅 방을 묶는다.
 * - 글: 게시판 방의 메시지(제목은 com.kkakkabatalk.post.title). 댓글: 그 글에 대한 스레드(m.thread).
 * - 목록: 공지(고정) 먼저, 그다음 최근 활동(새 댓글 포함) 순. 지운 글·댓글은 빼고 센다.
 * - 가입은 초대 또는 가입 신청(knock)으로만 받는다 (아무나 못 들어옴).
 */
import { kitError } from './errors.ts';
import { bodyOf, relOf, type TEvent } from './event.ts';

export const POST = 'com.kkakkabatalk.post';

export function communitySpace(name: string, me: string, server: string) {
  const n = name.trim().slice(0, 50);
  if (!n) throw kitError('required', '커뮤니티 이름을 넣어 주세요');
  return {
    space: { name: n, preset: 'private_chat', visibility: 'private', creation_content: { type: 'm.space' },
      initial_state: [{ type: 'm.room.join_rules', state_key: '', content: { join_rule: 'knock' } },
        { type: 'm.room.guest_access', state_key: '', content: { guest_access: 'forbidden' } }],
      power_level_content_override: { users: { [me]: 100 }, events_default: 100, invite: 50, kick: 50, ban: 50, redact: 50, state_default: 50 } },
    /** 스페이스 안에 만들 방 (만든 뒤 m.space.child 로 잇는다) */
    rooms: [{ key: 'board', name: `${n} 게시판` }, { key: 'chat', name: `${n} 수다방` }],
    child: (roomId: string, order: string) => ({ type: 'm.space.child', state_key: roomId, content: { via: [server], order } }),
  };
}

export function postContent(title: string, body: string) {
  const t = title.trim().slice(0, 80), b = body.trim().slice(0, 5000);
  if (!t || !b) throw kitError('required', '제목과 내용을 넣어 주세요');
  return { msgtype: 'm.text', body: `${t}\n\n${b}`, [POST]: { title: t } };
}
export const commentContent = (postId: string, body: string) => ({
  msgtype: 'm.text', body: body.trim().slice(0, 1000),
  'm.relates_to': { rel_type: 'm.thread', event_id: postId, is_falling_back: true, 'm.in_reply_to': { event_id: postId } },
});

export interface BoardPost { id: string; sender: string; ts: number; title: string; preview: string; comments: number; lastActivity: number; likes: number; pinned: boolean }

export function board(events: readonly TEvent[], pinned: readonly string[] = []): BoardPost[] {
  const posts = new Map<string, BoardPost>();
  for (const e of events) {
    if (e.type !== 'm.room.message' || e.redacted) continue;
    const t = (e.content[POST] as { title?: unknown } | undefined)?.title;
    if (typeof t !== 'string' || relOf(e).rel_type) continue;
    const body = bodyOf(e).slice(t.length).trim();
    posts.set(e.event_id, { id: e.event_id, sender: e.sender, ts: e.origin_server_ts, title: t, preview: body.replace(/\s+/g, ' ').slice(0, 80),
      comments: 0, lastActivity: e.origin_server_ts, likes: 0, pinned: pinned.includes(e.event_id) });
  }
  const liked = new Set<string>();
  for (const e of events) {
    if (e.redacted) continue;
    const r = relOf(e), p = r.event_id ? posts.get(r.event_id) : undefined;
    if (!p) continue;
    if (e.type === 'm.room.message' && r.rel_type === 'm.thread') { p.comments++; p.lastActivity = Math.max(p.lastActivity, e.origin_server_ts); }
    if (e.type === 'm.reaction' && r.rel_type === 'm.annotation' && r.key !== 'repost' && r.key !== '▼' && !liked.has(`${p.id}|${e.sender}`)) { liked.add(`${p.id}|${e.sender}`); p.likes++; }
  }
  return [...posts.values()].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.lastActivity - a.lastActivity);
}
