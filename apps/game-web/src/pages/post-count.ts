/** 글 카드의 공감과 투표를 센다 */
import { KitError } from '../talk/kit/errors.ts';
import { relOf, type TEvent } from '../talk/kit/event.ts';
const record = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};

export const FEELS = [['👍', '좋아요'], ['❤️', '최고예요'], ['👏', '박수'], ['😆', '웃겨요'], ['😮', '놀라워요'], ['😢', '슬퍼요'], ['💪', '힘내요']] as const;
/** 한 사람이 글 하나에 공감 하나. 마지막에 고른 것만 센다 */
export function feels(evs: readonly TEvent[], id: string, me: string) {
  const last = new Map<string, TEvent>(), count = new Map<string, number>();
  for (const e of evs) {
    const r = relOf(e);
    if (e.type !== 'm.reaction' || e.redacted || r.rel_type !== 'm.annotation' || r.event_id !== id || typeof r.key !== 'string' || r.key.length > 16 || !/^\p{Extended_Pictographic}/u.test(r.key)) continue;
    const old = last.get(e.sender); if (!old || old.origin_server_ts <= e.origin_server_ts) last.set(e.sender, e);
  }
  for (const e of last.values()) { const k = relOf(e).key!; count.set(k, (count.get(k) ?? 0) + 1); }
  const who = new Map<string, string[]>(); for (const e of last.values()) { const k = relOf(e).key!; who.set(k, [...who.get(k) ?? [], e.sender]); }
  return { who, total: last.size, top: [...count].sort((a, b) => b[1] - a[1]).map(([k]) => k).slice(0, 3), mine: last.get(me), count };
}

/** 글 속 투표: 보기 2~6개, 한 사람 한 표(마지막 표). 돈이나 포인트를 걸지 않는다 */
export const POLL = 'com.kkakkabatalk.quickpoll', VOTE = 'com.kkakkabatalk.quickvote';
export const pollOptions = (text: string) => {
  const o = [...new Set(text.split('\n').map((x) => x.trim().slice(0, 40)).filter(Boolean))];
  if (o.length === 1 || o.length > 6) throw new KitError('invalid', '투표 보기는 2개부터 6개까지 넣어 주세요.');
  return o;
};
export function pollCount(evs: readonly TEvent[], id: string, options: number, me: string) {
  const last = new Map<string, { n: number; ts: number }>();
  for (const e of evs) {
    const v = record(e.content[VOTE]); if (e.type !== VOTE || e.redacted || v.post !== id || !Number.isInteger(v.pick) || (v.pick as number) < 0 || (v.pick as number) >= options) continue;
    if ((last.get(e.sender)?.ts ?? -1) <= e.origin_server_ts) last.set(e.sender, { n: v.pick as number, ts: e.origin_server_ts });
  }
  const count = Array.from({ length: options }, () => 0); for (const v of last.values()) count[v.n]!++;
  return { count, total: last.size, mine: last.get(me)?.n };
}

/** 질문 글에서 글쓴이가 고른 답. 마지막에 고른 것만 보고, 빈 값이면 거둔 것 */
export const ANSWER = 'com.kkakkabatalk.answer';
export function answerOf(evs: readonly TEvent[], id: string, author: string): string {
  let at = -1, pick = ''; for (const e of evs) { const v = record(e.content[ANSWER]); if (e.type === ANSWER && !e.redacted && e.sender === author && v.post === id && typeof v.pick === 'string' && e.origin_server_ts >= at) { at = e.origin_server_ts; pick = v.pick; } } return pick;
}
