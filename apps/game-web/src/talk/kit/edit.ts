/**
 * 메시지 수정·삭제.
 * - 수정: Matrix m.replace (m.new_content). 보낸 사람 본인의 수정만 인정하고, 가장 늦은 수정을 보여 준다.
 * - 모두에게서 삭제: 보낸 사람이 정해진 시간 안에 지운다(redact). 방 관리자는 시간 제한 없이 지울 수 있다.
 * - 나에게서만 삭제: 서버에 보내지 않고 기기에만 숨긴다 (hiddenIds).
 */
import { bodyOf, relOf, type TEvent } from './event.ts';

export const EDIT_WINDOW_MS = 24 * 3600_000;   // 수정 가능 시간
export const DELETE_WINDOW_MS = 24 * 3600_000; // 모두에게서 삭제 가능 시간

export function editContent(target: TEvent, newBody: string) {
  const body = newBody.trim();
  return { msgtype: 'm.text', body: `* ${body}`, 'm.new_content': { msgtype: 'm.text', body }, 'm.relates_to': { rel_type: 'm.replace', event_id: target.event_id } };
}

export interface Shown { body: string; edited: boolean; deleted: boolean }

/** 메시지 id → 지금 보여 줄 글 (수정·삭제 반영). 수정 이벤트 자체는 목록에서 빼고 그린다(isEdit). */
export function applyEdits(events: readonly TEvent[]): Map<string, Shown> {
  const orig = new Map<string, TEvent>();
  for (const e of events) if (e.type === 'm.room.message' && relOf(e).rel_type !== 'm.replace') orig.set(e.event_id, e);
  const best = new Map<string, TEvent>();
  for (const e of events) {
    const r = relOf(e);
    if (e.type !== 'm.room.message' || e.redacted || r.rel_type !== 'm.replace' || typeof r.event_id !== 'string') continue;
    const o = orig.get(r.event_id);
    if (!o || o.sender !== e.sender) continue; // 남의 메시지 수정은 무시
    const nc = e.content['m.new_content'] as { body?: unknown } | undefined;
    if (typeof nc?.body !== 'string') continue;
    const cur = best.get(r.event_id);
    if (!cur || e.origin_server_ts > cur.origin_server_ts || (e.origin_server_ts === cur.origin_server_ts && e.event_id > cur.event_id)) best.set(r.event_id, e);
  }
  const out = new Map<string, Shown>();
  for (const [id, o] of orig) {
    const ed = best.get(id);
    out.set(id, o.redacted ? { body: '삭제된 메시지입니다.', edited: false, deleted: true }
      : { body: ed ? String((ed.content['m.new_content'] as { body: string }).body) : bodyOf(o), edited: !!ed, deleted: false });
  }
  return out;
}

export const isEdit = (e: TEvent) => relOf(e).rel_type === 'm.replace';

export function canEdit(e: TEvent, me: string, now: number) {
  return e.sender === me && !e.redacted && e.type === 'm.room.message' && e.content.msgtype === 'm.text' && now - e.origin_server_ts <= EDIT_WINDOW_MS;
}
/** 모두에게서 삭제할 수 있나: 내 메시지는 정해진 시간 안, 관리자(isAdmin)는 언제나 */
export function canDeleteForAll(e: TEvent, me: string, now: number, isAdmin = false) {
  if (e.redacted) return false;
  return isAdmin || (e.sender === me && now - e.origin_server_ts <= DELETE_WINDOW_MS);
}
