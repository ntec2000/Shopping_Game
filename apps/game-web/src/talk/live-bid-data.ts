/** 라이브 경매의 모양과 규칙 (약속: docs/API-LIVE.md). 값과 이긴 사람은 서버가 정하고 앱은 보여 주기만 한다 */
export const LIVE_BID = 'com.kkakkabatalk.live.bid';
export interface BidRef { live: string; id: string; key: string; title: string }
export interface BidState { state: 'open' | 'closed' | 'canceled'; price: number; next: number; endsAt: number; serverNow: number; bidders: number; last: { nick: string; price: number; at: number }[]; mine: boolean }
export const readBid = (x: unknown): BidRef | null => { const v = x as Partial<BidRef> | null; return v && [v.live, v.id, v.key].every((s) => typeof s === 'string' && /^[\w-]{1,128}$/.test(s)) && typeof v.title === 'string' ? { live: v.live!, id: v.id!, key: v.key!, title: v.title.slice(0, 40) } : null; };
/** 이 라이브의 마지막 물건. 진행자가 올린 글만 믿는다 */
export const bidNow = (msgs: readonly { sender: string; deleted?: unknown; content?: Record<string, unknown> }[], live: string, host: (u: string) => boolean) => { for (let i = msgs.length; i--;) { const m = msgs[i]!, b = m.deleted ? null : readBid(m.content?.[LIVE_BID]); if (b?.live === live && host(m.sender)) return b; } return null; };
/** 숫자 칸을 원으로. 틀리면 null */
export const wonOf = (t: string, max = 100_000_000) => { const s = t.replaceAll(',', '').trim(), n = Number(s); return s && Number.isInteger(n) && n >= 1 && n <= max ? n : null; };
export const leftSec = (s: BidState, seen: number, now: number) => s.state === 'open' ? Math.max(0, Math.ceil((s.endsAt - s.serverNow - (now - seen)) / 1000)) : 0;
