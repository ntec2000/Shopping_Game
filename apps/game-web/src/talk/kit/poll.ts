/**
 * 투표 (MSC3381, Element와 같은 불안정 이름 org.matrix.msc3381.*).
 * - 한 사람은 마지막 응답만 센다. 마감 뒤 응답은 무시. 고를 수 있는 수(max)보다 많으면 앞에서 자른다.
 * - 모르는 보기를 고른 응답은 무효(그 사람은 투표 안 한 것으로).
 * - 마감은 투표를 만든 사람만 할 수 있다.
 * - 익명이 아닌(disclosed) 투표만 진행 중에 결과를 보인다. 마감되면 모두 보인다.
 */
import { kitError } from './errors.ts';
import { relOf, type TEvent } from './event.ts';

export const POLL_START = 'org.matrix.msc3381.poll.start';
export const POLL_RESPONSE = 'org.matrix.msc3381.poll.response';
export const POLL_END = 'org.matrix.msc3381.poll.end';
const TEXT = 'org.matrix.msc1767.text';
const DISCLOSED = 'org.matrix.msc3381.poll.disclosed', UNDISCLOSED = 'org.matrix.msc3381.poll.undisclosed';

export function pollStart(question: string, answers: readonly string[], opt: { max?: number; disclosed?: boolean } = {}) {
  const list = answers.map((a) => a.trim()).filter(Boolean).slice(0, 20);
  if (!question.trim() || list.length < 2) throw kitError('poll', '질문과 보기 2개 이상이 필요해요');
  return {
    [TEXT]: `${question.trim()}\n${list.map((a, i) => `${i + 1}. ${a}`).join('\n')}`,
    [POLL_START]: { kind: opt.disclosed === false ? UNDISCLOSED : DISCLOSED, max_selections: Math.max(1, Math.min(opt.max ?? 1, list.length)),
      question: { [TEXT]: question.trim() }, answers: list.map((a, i) => ({ id: `a${i + 1}`, [TEXT]: a })) },
  };
}
export const pollVote = (pollId: string, answerIds: readonly string[]) =>
  ({ 'm.relates_to': { rel_type: 'm.reference', event_id: pollId }, [POLL_RESPONSE]: { answers: [...answerIds] } });
export const pollEnd = (pollId: string, text = '투표가 끝났어요') =>
  ({ 'm.relates_to': { rel_type: 'm.reference', event_id: pollId }, [TEXT]: text, [POLL_END]: {} });

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : ''); // 남이 보낸 값: 글자가 아니면 버린다
export interface PollView {
  question: string; answers: { id: string; text: string; votes: number; voters: string[] }[];
  max: number; disclosed: boolean; ended: boolean; total: number; myVote: string[]; showResults: boolean; winners: string[];
}

export function tally(start: TEvent, related: readonly TEvent[], me: string): PollView | null {
  const p = start.content[POLL_START] as { kind?: string; max_selections?: unknown; question?: Record<string, unknown>; answers?: { id?: unknown }[] } | undefined;
  if (start.type !== POLL_START || !p || !Array.isArray(p.answers)) return null;
  const answers = p.answers.filter((a): a is { id: string } => typeof a?.id === 'string').slice(0, 20).map((a) => ({ id: a.id, text: str((a as Record<string, unknown>)[TEXT], 200), votes: 0, voters: [] as string[] }));
  const ids = new Set(answers.map((a) => a.id));
  const max = Math.max(1, Math.min(typeof p.max_selections === 'number' && p.max_selections > 1 ? Math.floor(p.max_selections) : 1, answers.length));
  const mine = (e: TEvent) => !e.redacted && relOf(e).rel_type === 'm.reference' && relOf(e).event_id === start.event_id;
  const end = related.filter((e) => e.type === POLL_END && mine(e) && e.sender === start.sender).sort((a, b) => a.origin_server_ts - b.origin_server_ts)[0];
  const last = new Map<string, TEvent>();
  for (const e of related) {
    if (e.type !== POLL_RESPONSE || !mine(e) || (end && e.origin_server_ts > end.origin_server_ts)) continue;
    const cur = last.get(e.sender);
    if (!cur || e.origin_server_ts >= cur.origin_server_ts) last.set(e.sender, e);
  }
  let myVote: string[] = [];
  for (const [who, e] of last) {
    const raw = (e.content[POLL_RESPONSE] as { answers?: unknown } | undefined)?.answers;
    if (!Array.isArray(raw)) continue;
    const pick = [...new Set(raw.slice(0, max))];
    if (!pick.length || pick.some((x) => typeof x !== 'string' || !ids.has(x))) continue; // 빈 응답 = 취소, 모르는 보기 = 무효
    for (const a of answers) if (pick.includes(a.id)) { a.votes++; a.voters.push(who); }
    if (who === me) myVote = pick as string[];
  }
  const total = [...last.keys()].filter((w) => answers.some((a) => a.voters.includes(w))).length;
  const disclosed = p.kind === DISCLOSED, ended = !!end, top = Math.max(0, ...answers.map((a) => a.votes));
  const showResults = ended || disclosed;
  if (!showResults) for (const a of answers) { a.votes = 0; a.voters = []; } // 익명 투표는 끝날 때까지 결과를 숨긴다
  return { question: str(p.question?.[TEXT], 500), answers, max, disclosed, ended, total, myVote, showResults, winners: ended && top > 0 ? answers.filter((a) => a.votes === top).map((a) => a.id) : [] };
}
