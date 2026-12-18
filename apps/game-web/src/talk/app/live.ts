/**
 * 라이브 방송 경매: 진행자가 방송하며 상품을 하나씩 올리고, 시청자는 무료로 입찰한다(입찰에 돈·포인트 안 씀).
 * 낙찰자는 매장에서 낙찰가로 살 수 있는 권리(쿠폰)를 받는다. 실제 결제는 매장에서.
 * - 영상: LiveKit 같은 방송 서버가 필요(나중). 지금은 방 안 진행·입찰 규칙만.
 * - 마감 10초 안 입찰이 들어오면 10초 연장(최대 10번). 최소 올림폭. 청소년은 입찰 불가(safety).
 */
import { kitError } from '../kit/errors.ts';
import type { TEvent } from '../kit/event.ts';

export const LIVE_AUCTION = 'com.kkakkabatalk.live_auction';
export interface LiveItem { id: string; title: string; start: number; step: number; opensAt: number; seconds: number }
export const liveItem = (i: LiveItem) => {
  if (!(i.start >= 0 && i.step >= 100 && i.seconds >= 30 && i.seconds <= 600)) throw kitError('invalid', '경매 설정이 맞지 않아요');
  return { msgtype: 'm.notice', body: `🔴 라이브 경매: ${i.title.slice(0, 40)} 시작가 ${i.start.toLocaleString('ko-KR')}원`, [LIVE_AUCTION]: { ...i, title: i.title.slice(0, 40), action: 'item' } };
};
export const liveBid = (itemId: string, amount: number) => ({ msgtype: 'm.notice', body: `🙋 ${amount.toLocaleString('ko-KR')}원`, [LIVE_AUCTION]: { itemId, amount, action: 'bid' } });

/** 서버 시각(origin_server_ts) 순서로 규칙을 적용한다. host만 상품을 올릴 수 있다 */
export function liveState(events: readonly TEvent[], host: string, itemId: string, now: number) {
  let item: LiveItem | null = null;
  const bids: { user: string; amount: number; at: number }[] = [];
  let endsAt = 0, ext = 0;
  for (const e of [...events].sort((a, b) => a.origin_server_ts - b.origin_server_ts)) {
    const c = e.content[LIVE_AUCTION] as (Partial<LiveItem> & { action?: string; itemId?: string; amount?: number }) | undefined;
    if (!c || e.redacted) continue;
    if (c.action === 'item' && c.id === itemId && e.sender === host && !item) { item = c as LiveItem; endsAt = item.opensAt + item.seconds * 1000; continue; }
    if (!item || c.action !== 'bid' || c.itemId !== itemId || e.sender === host) continue;
    const t = e.origin_server_ts;
    if (t < item.opensAt || t >= endsAt) continue;
    const top = bids.at(-1)?.amount ?? item.start - item.step;
    const amt = Number(c.amount);
    if (!Number.isInteger(amt) || amt < top + item.step || amt > top + item.step * 50) continue; // 너무 큰 값(실수·장난) 무시
    if (bids.at(-1)?.user === e.sender) continue; // 내가 1등이면 또 못 올림
    bids.push({ user: e.sender, amount: amt, at: t });
    if (endsAt - t < 10_000 && ext < 10) { endsAt = t + 10_000; ext++; }
  }
  if (!item) return null;
  const top = bids.at(-1) ?? null;
  return { item, bids: bids.length, top, nextMin: (top?.amount ?? item.start - item.step) + item.step, endsAt, extended: ext,
    status: now < item.opensAt ? 'ready' : now < endsAt ? 'open' : top ? 'sold' : 'unsold' as 'ready' | 'open' | 'sold' | 'unsold' };
}
