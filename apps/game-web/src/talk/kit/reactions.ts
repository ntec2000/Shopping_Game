/**
 * 공감 (Matrix m.reaction, rel_type m.annotation). 같은 사람이 같은 표시를 두 번 눌러도 한 번으로 센다.
 * 공감을 취소하면 그 m.reaction 이벤트를 지운다(redact): 지운 이벤트는 세지 않는다.
 */
import { relOf, type TEvent } from './event.ts';

/** 카톡식 공감 6종 */
export const REACTIONS = ['❤️', '👍', '💕', '😆', '😮', '😢', '✅'] as const;

export const reactionContent = (eventId: string, key: string) => ({ 'm.relates_to': { rel_type: 'm.annotation', event_id: eventId, key } });

export interface ReactionSum { key: string; count: number; senders: string[]; mine: string | null /** 내 공감 이벤트 id (취소할 때 지움) */ }

/** 대상 메시지 id → 공감 목록 (많은 순, 같으면 먼저 받은 순) */
export function aggregate(events: readonly TEvent[], me: string): Map<string, ReactionSum[]> {
  const by = new Map<string, Map<string, ReactionSum & { first: number }>>();
  for (const e of events) {
    if (e.type !== 'm.reaction' || e.redacted) continue;
    const r = relOf(e);
    if (r.rel_type !== 'm.annotation' || typeof r.event_id !== 'string' || typeof r.key !== 'string' || !r.key || r.key.length > 64) continue;
    const per = by.get(r.event_id) ?? new Map();
    const s = per.get(r.key) ?? { key: r.key, count: 0, senders: [], mine: null, first: e.origin_server_ts };
    if (!s.senders.includes(e.sender)) { s.senders.push(e.sender); s.count++; }
    if (e.sender === me) s.mine = e.event_id;
    per.set(r.key, s); by.set(r.event_id, per);
  }
  const out = new Map<string, ReactionSum[]>();
  for (const [id, per] of by) out.set(id, [...per.values()].sort((a, b) => b.count - a.count || a.first - b.first).map(({ first: _f, ...s }) => s));
  return out;
}

/** 눌렀을 때 할 일: 이미 내가 눌렀으면 그 이벤트를 지우고, 아니면 새로 보낸다 */
export function toggle(sums: readonly ReactionSum[] | undefined, key: string): { send: boolean; redact: string | null } {
  const mine = sums?.find((s) => s.key === key)?.mine ?? null;
  return mine ? { send: false, redact: mine } : { send: true, redact: null };
}
