/**
 * 공지 (방 상단 고정). Matrix m.room.pinned_events 상태 이벤트 { pinned: [이벤트 id] }.
 * 새로 고정한 것이 맨 앞(최신 공지)이 되고, 최대 20개만 둔다.
 */
export const MAX_PINS = 20;

const clean = (pinned: unknown): string[] => Array.isArray(pinned) ? pinned.filter((x): x is string => typeof x === 'string' && x.startsWith('$')) : [];

export function pin(current: unknown, eventId: string) {
  return { pinned: [eventId, ...clean(current).filter((x) => x !== eventId)].slice(0, MAX_PINS) };
}
export function unpin(current: unknown, eventId: string) {
  return { pinned: clean(current).filter((x) => x !== eventId) };
}
/** 방 위에 띄울 공지: 맨 앞 것. 지워진 메시지는 건너뛴다 */
export function notice(current: unknown, gone: (id: string) => boolean = () => false): string | null {
  return clean(current).find((id) => !gone(id)) ?? null;
}
