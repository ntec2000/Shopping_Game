/**
 * 판매자센터의 셈: 매출 장부, 단골 통계, 할 일. 화면과 서버는 모른다.
 * 장부는 사장님만 보는 계정 칸에 달마다 하나씩 둔다. 1:1 대화의 주문 기록은 한 달이 지나면 지워지기 때문이다.
 */
import type { Answer, Ask, Book, Goods, Quote, State, Told } from './shop.ts';

import type { Fee } from '../desk.ts';
export const SALES = 'com.kkakkabatalk.sales.', CENTER = 'com.kkakkabatalk.shop_center';
export const CHANNELS = { delivery: '배달', parcel: '택배', pickup: '픽업', visit: '예약·수강권', gift: '선물', trip: '여행·맛집', quote: '견적' } as const;
export type Channel = keyof typeof CHANNELS;
/** 하루, 한 가게, 한 방법마다 한 줄. won은 판 돈, back은 돌려준 돈, got은 받았다고 확인한 돈 */
export interface Row { shop: string; day: string; ch: Channel; n: number; won: number; back: number; got: number }
/** who: 가게마다 이 달에 이용을 마친 손님과 횟수 */
export interface Month { rows: Row[]; who: Record<string, Record<string, number>> }
const DAY = 86_400_000, ok = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0, plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
/** 한국 날짜 */
export const dayOf = (ms: number) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
export const monthOf = (ms: number) => dayOf(ms).slice(0, 7).replace('-', '');

export function readMonth(v: unknown): Month {
  const m = plain(v) ? v : {}, who: Month['who'] = Object.create(null) as Month['who'];
  if (plain(m.who)) for (const [s, l] of Object.entries(m.who)) if (plain(l)) who[s] = Object.fromEntries(Object.entries(l).filter(([, n]) => ok(n)) as [string, number][]);
  return { who, rows: (Array.isArray(m.rows) ? m.rows : []).filter((r) => plain(r) && typeof r.shop === 'string' && /^\d{4}-\d\d-\d\d$/.test(String(r.day)) && typeof r.ch === 'string' && Object.hasOwn(CHANNELS, r.ch) && ok(r.n) && ok(r.won) && ok(r.back) && ok(r.got)) as Row[] };
}
export const channelOf = (b: Book): Channel => b.svc ? 'quote' : b.stay ? 'trip' : b.way === 'gift' || b.gift ? 'gift' : b.dlv ? b.dlv.post ? 'parcel' : 'delivery' : b.way === 'visit' ? 'visit' : 'pickup';
/** 이용을 마친 주문을 장부에 더한다 */
export function addSale(m: Month, x: { shop: string; ch: Channel; won: number; who: string }, now: number): Month {
  const day = dayOf(now), at = m.rows.findIndex((r) => r.shop === x.shop && r.day === day && r.ch === x.ch), old = m.rows[at] ?? { shop: x.shop, day, ch: x.ch, n: 0, won: 0, back: 0, got: 0 }, row = { ...old, n: old.n + 1, won: old.won + x.won }, mine = m.who[x.shop] ?? {};
  return { rows: at < 0 ? [...m.rows, row] : m.rows.map((r, i) => i === at ? row : r), who: { ...m.who, [x.shop]: { ...mine, [x.who]: (mine[x.who] ?? 0) + 1 } } };
}
/** 반품을 받아들인 돈. 반품한 날의 줄에 적는다 */
export function addBack(m: Month, x: { shop: string; ch: Channel; won: number }, now: number): Month {
  const day = dayOf(now), hit = (r: Row) => r.shop === x.shop && r.day === day && r.ch === x.ch;
  return m.rows.some(hit) ? { ...m, rows: m.rows.map((r) => hit(r) ? { ...r, back: r.back + x.won } : r) } : { ...m, rows: [...m.rows, { shop: x.shop, day, ch: x.ch, n: 0, won: 0, back: x.won, got: 0 }] };
}
export const netOf = (r: Row) => r.won - r.back;
export const paid = (r: Row) => r.got >= netOf(r);
/** 받았다고 표시하거나 되돌린다 */
export const markPaid = (m: Month, x: Row): Month => ({ ...m, rows: m.rows.map((r) => r.shop === x.shop && r.day === x.day && r.ch === x.ch ? { ...r, got: paid(r) ? 0 : Math.max(0, netOf(r)) } : r) });
/** 총관리자가 정한 수수료율로 셈만 한다. 실제로 빠져나가는 돈은 없다 */
export const FEE_OF: Record<Channel, keyof Fee> = { delivery: 'delivery', parcel: 'market', quote: 'market', pickup: 'offline', visit: 'offline', gift: 'gift', trip: 'travel' };
export const feeOf = (rows: readonly Row[], fee: Fee) => rows.reduce((a, r) => a + Math.round(Math.max(0, netOf(r)) * fee[FEE_OF[r.ch]] / 100), 0);
export const sum = (rows: readonly Row[]) => rows.reduce((a, r) => a + netOf(r), 0);
/** 오늘까지 7일의 매출 */
export const week = (rows: readonly Row[], now: number) => Array.from({ length: 7 }, (_, i) => { const at = now - (6 - i) * DAY, day = dayOf(at); return { at, day, won: sum(rows.filter((r) => r.day === day)) }; });
/** 단골 통계. months는 오래된 달부터. 재구매율은 이용한 손님 가운데 두 번 넘게 온 사람, 재방문은 이번 달에 다시 온 사람 */
export function guests(months: readonly { month: string; m: Month }[], shop: string, now: number) {
  const all = new Map<string, number>(), cur = monthOf(now); let again = 0;
  for (const { month, m } of months) for (const [id, n] of Object.entries(m.who[shop] ?? {})) { if (month === cur && (all.has(id) || n > 1)) again++; all.set(id, (all.get(id) ?? 0) + n); }
  const twice = [...all.values()].filter((n) => n > 1).length;
  return { all: all.size, rate: all.size ? Math.round(twice / all.size * 100) : 0, again };
}
export interface Deal1 { id: string; who: string; mine: Ask | Book; theirs: Quote | Answer | Told | null; state: State }
export const TABS = { delivery: '배달', parcel: '택배', visit: '픽업·예약', gift: '선물', trip: '여행·맛집', quote: '견적', back: '반품·교환', ask: '문의' } as const;
export type Tab = keyof typeof TABS;
export const tabOf = (o: Deal1): Tab => { if (o.mine.order === 'ask') return o.mine.q ? 'ask' : 'quote'; const c = channelOf(o.mine); return c === 'pickup' || c === 'quote' ? 'visit' : c; };
export const isBack = (o: Deal1) => o.mine.order === 'book' && !!o.mine.back;
/** 사장님이 손대야 하는 주문인지. 받은 선물 주소는 보낼 때까지 남는다 */
export function needs(o: Deal1): boolean {
  if (isBack(o) && o.state === 'done') return !(o.theirs && 'back' in o.theirs && o.theirs.back);
  return o.state === 'asked' || o.state === 'wait' || (o.state === 'yes' || o.state === 'cook' ? o.mine.order === 'book' && !!o.mine.dlv : false);
}
/** 처리할 것부터, 그다음 새것부터 */
export const queue = <T extends Deal1 & { at: number }>(list: readonly T[]) => [...list].sort((a, b) => Number(needs(b)) - Number(needs(a)) || b.at - a.at);
export const LOW = 3;
export const lowStock = (list: readonly Goods[]) => list.filter((g) => g.st === 'on' && g.left >= 0 && g.left <= LOW);
export const searchGoods = (list: readonly Goods[], q: string, kind: string, st: string, bizName: (b: string) => string) => { const t = q.trim().toLowerCase(); return list.filter((g) => (!kind || g.kind === kind) && (!st || g.st === st) && (!t || `${g.name} ${g.desc} ${bizName(g.biz)}`.toLowerCase().includes(t))); };
/** 운영자에게 보내는 실적: 이번 달 길마다 주문 수, 판 돈, 돌려준 돈. 손님과 상품은 넣지 않는다 */
export type Share = Partial<Record<Channel, { n: number; won: number; back: number }>>;
export function shareOf(rows: readonly Row[], shop: string, month: string): Share {
  const out: Share = {};
  for (const r of rows) if (r.shop === shop && r.day.slice(0, 7).replace('-', '') === month) { const o = out[r.ch] ??= { n: 0, won: 0, back: 0 }; o.n += r.n; o.won += r.won; o.back += r.back; }
  return out;
}
export interface Center { shop: string; order: boolean; ask: boolean; stock: boolean; share: string[] }
export const readCenter = (v: unknown): Center => { const c = plain(v) ? v : {}; return { shop: typeof c.shop === 'string' ? c.shop : '', order: c.order !== false, ask: c.ask !== false, stock: c.stock !== false, share: (Array.isArray(c.share) ? c.share : []).filter((x): x is string => typeof x === 'string').slice(0, 5) }; };
