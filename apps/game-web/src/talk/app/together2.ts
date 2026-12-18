/**
 * 단체톡 공동구매 · 모임(일정·출석·회비 기록) · 친구 챌린지.
 * 돈은 앱이 받지 않는다: 공동구매 결제는 매장에서, 회비는 기록만(누가 냈는지 표시).
 * 챌린지에 포인트·돈을 거는 내기는 막는다.
 */
import { kitError } from '../kit/errors.ts';
import type { TEvent } from '../kit/event.ts';
import { WAGER } from './safety.ts';

/* ── 공동구매: 목표 인원이 모이면 매장 할인가로 예약, 결제·수령은 매장에서 ── */
export const GROUPBUY = 'com.kkakkabatalk.groupbuy';
export interface GroupBuy { id: string; storeId: string; item: string; price: number; salePrice: number; goal: number; maxQty: number; deadline: number; pickup: string }
export function groupBuyStart(g: GroupBuy, now: number) {
  if (!(g.salePrice > 0 && g.salePrice < g.price) || !Number.isInteger(g.price)) throw kitError('invalid', '가격이 맞지 않아요');
  if (!(g.goal >= 2 && g.goal <= 500) || !(g.maxQty >= 1 && g.maxQty <= 20)) throw kitError('invalid', '인원·수량이 맞지 않아요');
  if (g.deadline <= now + 600_000 || g.deadline > now + 14 * 86_400_000) throw kitError('invalid', '마감은 10분 뒤~14일 안이에요');
  const off = Math.round((1 - g.salePrice / g.price) * 100);
  return { msgtype: 'm.notice', body: `🛒 공동구매: ${g.item.slice(0, 40)} ${off}% (${g.goal}명 모이면)`, [GROUPBUY]: { ...g, item: g.item.slice(0, 40), pickup: g.pickup.slice(0, 80), action: 'start' } };
}
export const groupBuyJoin = (id: string, qty: number) => ({ msgtype: 'm.notice', body: `🙋 공동구매 참여 ${qty}개`, [GROUPBUY]: { id, qty, action: 'join' } });
export function groupBuyState(events: readonly TEvent[], id: string, now: number) {
  let g: GroupBuy | null = null; let by = '';
  const qty = new Map<string, number>();
  for (const e of [...events].sort((a, b) => a.origin_server_ts - b.origin_server_ts)) {
    const c = e.content[GROUPBUY] as (Partial<GroupBuy> & { action?: string; qty?: number }) | undefined;
    if (!c || c.id !== id || e.redacted) continue;
    if (c.action === 'start' && !g) { g = c as GroupBuy; by = e.sender; continue; }
    if (!g || e.origin_server_ts > g.deadline || c.action !== 'join') continue;
    const q = Math.floor(Number(c.qty));
    if (q <= 0) qty.delete(e.sender); else qty.set(e.sender, Math.min(q, g.maxQty)); // 0개 = 취소, 마지막 값이 유효
  }
  if (!g) return null;
  const people = qty.size, closed = now >= g.deadline;
  return { ...g, organizer: by, people, total: [...qty.values()].reduce((s, v) => s + v, 0), mine: (u: string) => qty.get(u) ?? 0,
    reached: people >= g.goal, closed, result: closed ? (people >= g.goal ? 'success' : 'failed') : 'open' as 'success' | 'failed' | 'open' };
}

/* ── 모임: 일정·참석 답·출석·회비 기록 ── */
export const MEETUP = 'com.kkakkabatalk.meetup';
export type Rsvp = 'yes' | 'no' | 'maybe';
export const rsvpContent = (id: string, r: Rsvp) => ({ msgtype: 'm.notice', body: r === 'yes' ? '✅ 참석' : r === 'no' ? '❌ 불참' : '🤔 미정', [MEETUP]: { id, rsvp: r } });
export function rsvpCount(events: readonly TEvent[], id: string) {
  const last = new Map<string, Rsvp>();
  for (const e of [...events].sort((a, b) => a.origin_server_ts - b.origin_server_ts)) {
    const c = e.content[MEETUP] as { id?: string; rsvp?: Rsvp } | undefined;
    if (c?.id === id && c.rsvp && !e.redacted) last.set(e.sender, c.rsvp);
  }
  const by = (r: Rsvp) => [...last].filter(([, v]) => v === r).map(([k]) => k);
  return { yes: by('yes'), no: by('no'), maybe: by('maybe') };
}
/** 출석: 모임 시작 30분 전~끝날 때까지, 모임장이 보여 주는 4자리 숫자(시간마다 바뀜)로 체크 */
export function attendCode(meetupId: string, secret: string, now: number): string {
  let h = 2166136261;
  for (const ch of `${meetupId}:${secret}:${Math.floor(now / 60_000)}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return String(h % 10_000).padStart(4, '0');
}
export const attendOk = (meetupId: string, secret: string, code: string, start: number, end: number, now: number) =>
  now >= start - 30 * 60_000 && now <= end && [0, -60_000].some((d) => attendCode(meetupId, secret, now + d) === code);
/** 회비 기록(돈은 옮기지 않음): 모임장이 "낸 사람"을 적는다 */
export interface Dues { member: string; amount: number; paidAt: number; memo?: string }
export function duesSummary(list: readonly Dues[], members: readonly string[], perHead: number) {
  const paid = new Map<string, number>();
  for (const d of list) if (Number.isInteger(d.amount) && d.amount > 0) paid.set(d.member, (paid.get(d.member) ?? 0) + d.amount);
  return { total: [...paid.values()].reduce((s, v) => s + v, 0), unpaid: members.filter((m) => (paid.get(m) ?? 0) < perHead), paid: Object.fromEntries(paid) };
}

/* ── 친구 챌린지: 매일 인증, 내기 없음 ── */
export const CHALLENGE = 'com.kkakkabatalk.challenge';
export interface Challenge { id: string; title: string; days: number; start: number; goal: 'checkin' | 'game' | 'points' }
export function challengeStart(c: Challenge) {
  const title = c.title.trim().slice(0, 30);
  if (!title) throw kitError('required', '챌린지 이름을 넣어 주세요');
  if (WAGER.test(title)) throw kitError('invalid', '돈·포인트를 거는 챌린지는 만들 수 없어요');
  if (!(c.days >= 3 && c.days <= 30)) throw kitError('invalid', '기간은 3~30일이에요');
  return { msgtype: 'm.notice', body: `🏁 ${title} ${c.days}일 챌린지`, [CHALLENGE]: { ...c, title, action: 'start' } };
}
export const checkIn = (id: string, note = '') => ({ msgtype: 'm.notice', body: `✔️ 오늘 인증${note ? `: ${note.slice(0, 60)}` : ''}`, [CHALLENGE]: { id, action: 'checkin' } });
const day = (ms: number) => Math.floor((ms + 9 * 3_600_000) / 86_400_000);
export function challengeBoard(events: readonly TEvent[], c: Challenge) {
  const days = new Map<string, Set<number>>();
  const d0 = day(c.start);
  for (const e of events) {
    const x = e.content[CHALLENGE] as { id?: string; action?: string } | undefined;
    if (x?.id !== c.id || x.action !== 'checkin' || e.redacted) continue;
    const d = day(e.origin_server_ts) - d0;
    if (d < 0 || d >= c.days) continue;
    (days.get(e.sender) ?? days.set(e.sender, new Set()).get(e.sender)!).add(d);
  }
  return [...days].map(([user, s]) => ({ user, done: s.size, rate: Math.round((s.size / c.days) * 100), complete: s.size === c.days }))
    .sort((a, b) => b.done - a.done || a.user.localeCompare(b.user));
}
