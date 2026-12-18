/**
 * 채팅방 목록: 고정(즐겨찾기), 알림 끄기, 폴더(텔레그램), 안 읽음 표시, 나와의 채팅.
 * - 고정: 방 태그 m.favourite { order } / 폴더: 방 태그 u.폴더이름 / 안 읽음 표시: m.marked_unread
 * - 알림 끄기: 푸시 규칙 override/{방} actions [] (방마다)
 */
import { kitError } from './errors.ts';
export interface RoomInfo { roomId: string; name: string; lastTs: number; unread: number; tags: Record<string, { order?: number }>; markedUnread?: boolean; muted?: boolean; isSelf?: boolean }

export const FOLDER_PREFIX = 'u.';
export const pinTag = (order = 0.5) => ({ tag: 'm.favourite', content: { order } });
export function folderTag(name: string) {
  const n = name.trim().slice(0, 20);
  if (!n) throw kitError('required', '폴더 이름을 넣어 주세요');
  return { tag: FOLDER_PREFIX + n, content: {} };
}
export const folders = (rooms: readonly RoomInfo[]) =>
  [...new Set(rooms.flatMap((r) => Object.keys(r.tags).filter((t) => t.startsWith(FOLDER_PREFIX)).map((t) => t.slice(2))))].sort((a, b) => a.localeCompare(b, 'ko'));

/** 목록 순서: 나와의 채팅 → 고정(order) → 최근 대화. folder를 주면 그 폴더만, 'unread'면 안 읽은 방만 */
export function sortRooms(rooms: readonly RoomInfo[], filter?: { folder?: string; unread?: boolean; q?: string }): RoomInfo[] {
  const q = filter?.q?.replace(/\s+/g, '').toLowerCase() ?? '';
  return rooms.filter((r) => (!filter?.folder || r.tags[FOLDER_PREFIX + filter.folder]) && (!filter?.unread || r.unread > 0 || r.markedUnread)
    && (!q || r.name.replace(/\s+/g, '').toLowerCase().includes(q)))
    .sort((a, b) => Number(!!b.isSelf) - Number(!!a.isSelf)
      || Number('m.favourite' in b.tags) - Number('m.favourite' in a.tags)
      || (a.tags['m.favourite']?.order ?? 1) - (b.tags['m.favourite']?.order ?? 1)
      || b.lastTs - a.lastTs);
}
/** 아래쪽 탭 숫자: 알림 끈 방은 빼고 센다 */
export const badgeCount = (rooms: readonly RoomInfo[]) => rooms.reduce((s, r) => s + (r.muted ? 0 : r.unread + (r.markedUnread && !r.unread ? 1 : 0)), 0);

export const muteRule = (roomId: string) => ({ actions: [], conditions: [{ kind: 'event_match', key: 'room_id', pattern: roomId }] });
export const markUnread = (on: boolean) => ({ type: 'm.marked_unread', content: { unread: on } });

/** 나와의 채팅: 나 혼자 있는 방 (메모·파일 보관) */
export const selfRoom = () => ({ name: '나와의 채팅', preset: 'private_chat', visibility: 'private', invite: [], is_direct: false,
  creation_content: { 'com.kkakkabatalk.self': true },
  initial_state: [{ type: 'm.room.history_visibility', state_key: '', content: { history_visibility: 'joined' } }] });
