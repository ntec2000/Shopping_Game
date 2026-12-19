/**
 * 내 경매함 계산 (화면·알림 공용, DOM 없음).
 * - 관심 입찰방 알림: 마감 1분 전, 내가 1등에서 밀렸을 때 (방·회차마다 한 번)
 * - 경매 기록: 포인트 내역에서 경매로 받은 포인트만 골라 낸다 (서버·mock 같은 문구)
 */
import type { BidRoom } from '../api/bid-mock.ts';
import type { LedgerEntry } from '../api/types.ts';

/** 내가 관심 표시했거나 입찰한 방 */
export const isMine = (r: BidRoom) => r.watching || r.bids.some((b) => b.me);

export interface WatchMemo { ending: string[]; outbid: string[]; leader: Record<string, boolean> }
export const emptyMemo = (): WatchMemo => ({ ending: [], outbid: [], leader: {} });

/** 방 목록을 보고 새로 보낼 알림 문구와 바뀐 기억을 돌려준다. now는 서버 시각(ms). */
export function watchAlerts(rooms: readonly BidRoom[], now: number, memo: WatchMemo): { messages: string[]; memo: WatchMemo } {
  const next: WatchMemo = { ending: [...memo.ending], outbid: [...memo.outbid], leader: { ...memo.leader } };
  const messages: string[] = [];
  for (const r of rooms) {
    if (!isMine(r) || r.status !== 'live') continue;
    const key = `${r.id}@${r.startsAt}`, left = Date.parse(r.endsAt) - now;
    if (left > 0 && left <= 60_000 && !next.ending.includes(key)) {
      next.ending.push(key); messages.push(`관심 경매 "${r.item.name}" 마감 1분 전이에요`);
    }
    const was = next.leader[key];
    if (was && !r.leaderMe && !next.outbid.includes(`${key}:${r.top}`)) {
      next.outbid.push(`${key}:${r.top}`); messages.push(`"${r.item.name}"에서 누가 ${r.top.toLocaleString('ko-KR')}P로 더 높게 불렀어요`);
    }
    next.leader[key] = r.leaderMe;
  }
  // 오래된 기억은 버린다 (최근 50개)
  next.ending = next.ending.slice(-50); next.outbid = next.outbid.slice(-50);
  const keys = Object.keys(next.leader); if (keys.length > 50) for (const k of keys.slice(0, keys.length - 50)) delete next.leader[k];
  return { messages, memo: next };
}

export type RecordKind = 'win' | 'join' | 'mission';
export interface AuctionRecord { at: string; kind: RecordKind; text: string; points: number }

/** 포인트 내역에서 경매 기록만 (최신순) */
export function auctionRecords(ledger: readonly LedgerEntry[]): AuctionRecord[] {
  const out: AuctionRecord[] = [];
  for (const e of ledger) {
    if (e.amount <= 0 || !/경매|낙찰|입찰|흥정/.test(e.reason)) continue;
    const kind: RecordKind = e.reason.includes('미션') ? 'mission' : e.reason.includes('낙찰') ? 'win' : 'join';
    out.push({ at: e.at, kind, text: e.reason, points: e.amount });
  }
  return out.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

export function recordSummary(recs: readonly AuctionRecord[]) {
  return { wins: recs.filter((r) => r.kind === 'win' || r.kind === 'mission').length, joins: recs.filter((r) => r.kind === 'join').length,
    points: recs.reduce((s, r) => s + r.points, 0) };
}
