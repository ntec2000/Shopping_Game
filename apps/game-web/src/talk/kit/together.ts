/**
 * 까까바 전용 톡 기능 (돈·현금성 보상 없음, 포인트·할인 표시만).
 * 1) 함께 깎기  2) 미니게임 대결·방 순위  3) 매장 채널 쿠폰  4) AI 요약 요청  5) 번역 말풍선
 */
import { kitError } from './errors.ts';
import { bodyOf, type TEvent } from './event.ts';
import { channelRoom } from './extras.ts';
import { SHOP_ORIGINS } from './card.ts';

/* ── 1) 함께 깎기: 단체톡에서 같은 가격 내림 경매에 모이면 시작가가 더 내려간다 ── */
export const TOGETHER = 'com.kkakkabatalk.together';
/** 모인 사람 수 → 추가 할인 % (서버가 최종 확인, 여기 표는 화면 표시용) */
export const TOGETHER_TIERS = [{ people: 3, off: 3 }, { people: 5, off: 5 }, { people: 10, off: 8 }] as const;
export function togetherStart(roundId: number, startsAt: number, item: string) {
  if (!Number.isInteger(roundId) || roundId <= 0) throw kitError('invalid', '경매 회차가 맞지 않아요');
  return { msgtype: 'm.notice', body: `🤝 함께 깎기: ${item.slice(0, 40)} (${TOGETHER_TIERS[0].people}명 모이면 ${TOGETHER_TIERS[0].off}% 더)`,
    [TOGETHER]: { roundId, startsAt, item: item.slice(0, 40), action: 'start' } };
}
export const togetherJoin = (roundId: number) => ({ msgtype: 'm.notice', body: '🙋 함께 깎기 참여', [TOGETHER]: { roundId, action: 'join' } });
export const togetherLeave = (roundId: number) => ({ msgtype: 'm.notice', body: '함께 깎기 취소', [TOGETHER]: { roundId, action: 'leave' } });

export function togetherState(events: readonly TEvent[], roundId: number, now: number) {
  let start: { startsAt: number; item: string; by: string } | null = null;
  const members = new Set<string>();
  for (const e of [...events].sort((a, b) => a.origin_server_ts - b.origin_server_ts)) {
    const t = e.content[TOGETHER] as { roundId?: number; action?: string; startsAt?: number; item?: string } | undefined;
    if (!t || t.roundId !== roundId || e.redacted) continue;
    if (t.action === 'start' && !start && typeof t.startsAt === 'number') { start = { startsAt: t.startsAt, item: String(t.item ?? ''), by: e.sender }; members.add(e.sender); }
    else if (!start) continue;
    else if (e.origin_server_ts >= start.startsAt) continue; // 시작 뒤 참여는 무효
    else if (t.action === 'join') members.add(e.sender);
    else if (t.action === 'leave' && e.sender !== start.by) members.delete(e.sender);
  }
  if (!start) return null;
  const n = members.size;
  const tier = [...TOGETHER_TIERS].reverse().find((t) => n >= t.people) ?? null;
  const next = TOGETHER_TIERS.find((t) => n < t.people) ?? null;
  return { ...start, members: [...members], count: n, off: tier?.off ?? 0, next: next ? { need: next.people - n, off: next.off } : null,
    open: now < start.startsAt, leftMs: Math.max(0, start.startsAt - now) };
}

/* ── 2) 미니게임 대결·방 순위 (포인트·경품 없음, 자랑용) ── */
export const SCORE = 'com.kkakkabatalk.score';
export const GAME_ID = /^[a-z0-9-]{1,40}$/;
export function scoreContent(game: string, score: number, title: string) {
  if (!GAME_ID.test(game) || !Number.isSafeInteger(score) || score < 0) throw kitError('invalid', '점수가 맞지 않아요');
  return { msgtype: 'm.notice', body: `🎮 ${title.slice(0, 30)} ${score.toLocaleString('ko-KR')}점`, [SCORE]: { game, score } };
}
export interface BoardRow { user: string; score: number; at: number; rank: number }
/** 방 순위: 사람마다 최고 점수, 같으면 먼저 낸 사람이 위. since 이후만(예: 이번 주) */
export function roomBoard(events: readonly TEvent[], game: string, since = 0, top = 10): BoardRow[] {
  const best = new Map<string, { score: number; at: number }>();
  for (const e of events) {
    const s = e.content[SCORE] as { game?: string; score?: number } | undefined;
    if (!s || e.redacted || s.game !== game || typeof s.score !== 'number' || e.origin_server_ts < since) continue;
    const b = best.get(e.sender);
    if (!b || s.score > b.score || (s.score === b.score && e.origin_server_ts < b.at)) best.set(e.sender, { score: s.score, at: e.origin_server_ts });
  }
  const rows = [...best].map(([user, v]) => ({ user, ...v })).sort((a, b) => b.score - a.score || a.at - b.at);
  let rank = 0;
  return rows.slice(0, top).map((r, i) => ({ ...r, rank: i > 0 && rows[i - 1]!.score === r.score ? rank : (rank = i + 1) }));
}
/** 1:1 대결: 도전장 → 마감 전 각자 최고 점수 비교 */
export const duelContent = (game: string, title: string, to: string, until: number) => {
  if (!GAME_ID.test(game)) throw kitError('invalid', '게임이 맞지 않아요');
  return { msgtype: 'm.notice', body: `⚔️ ${title.slice(0, 30)} 대결 신청`, [SCORE]: { game, duel: { to, until } } };
};
export function duelResult(events: readonly TEvent[], game: string, a: string, b: string, from: number, until: number) {
  const pick = (u: string) => roomBoard(events.filter((e) => e.sender === u && e.origin_server_ts <= until), game, from, 1)[0]?.score ?? null;
  const sa = pick(a), sb = pick(b);
  const winner = sa === null && sb === null ? null : (sb === null || (sa !== null && sa > sb)) ? a : (sa === null || sb > sa) ? b : 'draw';
  return { a: sa, b: sb, winner };
}

/* ── 3) 매장 채널: 단골 매장 소식·쿠폰. 쿠폰은 보여 주기만, 사용은 쇼핑 화면(QR)에서 ── */
export const COUPON = 'com.kkakkabatalk.coupon';
export function storeChannel(storeName: string, storeId: string, me: string) {
  if (!/^[a-z0-9-]{1,40}$/.test(storeId)) throw kitError('invalid', '매장 아이디가 맞지 않아요');
  const r = channelRoom(`${storeName.trim().slice(0, 40)} 소식`, me, `store-${storeId}`);
  return { ...r, creation_content: { ...r.creation_content, 'com.kkakkabatalk.store': storeId }, topic: '단골 매장의 할인 소식과 쿠폰' };
}
export function couponContent(c: { storeId: string; title: string; until: number; couponId: string }, now: number) {
  if (!/^[a-z0-9-]{1,40}$/.test(c.storeId) || !/^[A-Za-z0-9-]{4,40}$/.test(c.couponId)) throw kitError('invalid', '쿠폰 정보가 맞지 않아요');
  if (c.until <= now) throw kitError('expired', '이미 끝난 쿠폰이에요');
  const url = `${SHOP_ORIGINS[0]}/reward/#/prize?coupon=${encodeURIComponent(c.couponId)}`;
  return { msgtype: 'm.notice', body: `🎟️ ${c.title.slice(0, 40)}\n${url}`, [COUPON]: { storeId: c.storeId, title: c.title.slice(0, 40), until: c.until, couponId: c.couponId, url } };
}
export function readCoupon(content: Record<string, unknown>, now: number) {
  const c = content[COUPON] as { storeId?: unknown; title?: unknown; until?: unknown; couponId?: unknown; url?: unknown } | undefined;
  if (!c || typeof c.url !== 'string' || typeof c.until !== 'number' || typeof c.title !== 'string') return null;
  try { if (!SHOP_ORIGINS.includes(new URL(c.url).origin)) return null; } catch { return null; }
  const left = c.until - now;
  return { title: c.title, url: c.url, until: c.until, expired: left <= 0, soon: left > 0 && left < 86_400_000 };
}

/* ── 4) AI 요약: 안 읽은 단체톡을 3줄로. 비밀 대화방은 보내지 않는다 ── */
export const SUMMARY_MIN = 3, SUMMARY_MAX = 300;
export function summaryRequest(events: readonly TEvent[], afterTs: number, name: (id: string) => string, opts: { encrypted: boolean }) {
  if (opts.encrypted) return { ok: false as const, why: '비밀 대화방은 요약하지 않아요' };
  const lines = events.filter((e) => e.type === 'm.room.message' && !e.redacted && e.origin_server_ts > afterTs && bodyOf(e).trim())
    .slice(-SUMMARY_MAX).map((e) => `${name(e.sender).slice(0, 20)}: ${bodyOf(e).replace(/\s+/g, ' ').slice(0, 200)}`);
  if (lines.length < SUMMARY_MIN) return { ok: false as const, why: `안 읽은 메시지가 ${SUMMARY_MIN}개 이상일 때 요약해요` };
  return { ok: true as const, count: lines.length, body: { kind: lines.length < 30 ? 'note' as const : 'summary' as const, lines, style: '3줄', lang: 'ko' } }; // 서버의 summary는 30줄부터 받는다
}
/** 서버 응답을 세 줄로 다듬기 (빈 줄·번호 정리, 줄마다 100자) */
export const summaryLines = (text: string, max = 3) => text.split('\n').map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim()).filter(Boolean).slice(0, max).map((l) => l.slice(0, 100));

/* ── 5) 번역 말풍선: 방마다 켜고, 내 말과 다른 언어일 때만 번역 버튼 ── */
export const TRANSLATE = 'com.kkakkabatalk.translate'; // 방 계정 데이터 { on: boolean, to: 'ko' }
export type Lang = 'ko' | 'ja' | 'zh' | 'en' | 'other';
export function guessLang(text: string): Lang {
  const t = text.replace(/[\s\d\p{P}\p{S}]/gu, '');
  if (!t) return 'other';
  const n = (re: RegExp) => (t.match(re) ?? []).length / t.length;
  if (n(/[\uac00-\ud7a3\u3131-\u318e]/g) > 0.3) return 'ko';
  if (n(/[\u3040-\u30ff]/g) > 0.1) return 'ja';
  if (n(/[\u4e00-\u9fff]/g) > 0.3) return 'zh';
  if (n(/[a-zA-Z]/g) > 0.6) return 'en';
  return 'other';
}
export const needsTranslate = (text: string, mine: Lang, on: boolean) => on && text.trim().length > 1 && text.length <= 2000 && guessLang(text) !== mine && guessLang(text) !== 'other';
/** 같은 글은 한 번만 번역(기기 안 캐시 키) */
export async function translateKey(text: string, to: Lang) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${to}\n${text}`));
  return [...new Uint8Array(d)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}
