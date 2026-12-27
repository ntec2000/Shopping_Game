/** 흐르는 한 줄 소식의 내용 고르기. 톡, 쇼핑, 게임이 함께 쓴다. 끈 종류는 이 기기에만 저장한다 */
import type { NewsItem } from '../news/ticker.ts';
import type { LiveFeed } from './livebar.ts';
export const KINDS = { news: '뉴스', stock: '주식 시세 (늦은 시세)', weather: '날씨와 미세먼지', show: '공연과 행사', ad: '광고' } as const; export type TickKind = keyof typeof KINDS;
const KEY = 'kkb-ticker-off';
export function tickOff(): TickKind[] { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown; return Array.isArray(v) ? v.filter((x): x is TickKind => typeof x === 'string' && x in KINDS) : []; } catch { return []; } }
export function setTick(kind: TickKind, on: boolean) { try { localStorage.setItem(KEY, JSON.stringify([...tickOff().filter((x) => x !== kind), ...(on ? [] : [kind])])); } catch { /* 저장소를 쓸 수 없는 환경 */ } dispatchEvent(new Event('kkb-ticker')); }
const n2 = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 2 });
/** 운영자 공지는 끌 수 없다 */
export function feedItems(notices: readonly NewsItem[], f: LiveFeed | null, off: readonly TickKind[]): NewsItem[] {
  const on = (k: TickKind) => !off.includes(k), items = [...notices];
  if (on('news')) { for (const n of f?.open ?? []) items.push({ title: n.title, href: n.url, source: n.source, urgent: false, at: n.at ?? null }); for (const n of f?.news ?? []) items.push({ title: n.title, href: n.url, source: n.source, urgent: false, at: n.at ?? null }); for (const n of f?.currents ?? []) items.push({ title: n.title, href: n.url, source: `${n.source} · Currents`, urgent: false, at: n.at ?? null }); }
  if (on('stock') && f?.stocks) for (const s of f.stocks.items) items.push({ title: `${s.name} ${n2.format(s.price)} ${s.rate > 0 ? '▲' : s.rate < 0 ? '▼' : '–'}${n2.format(Math.abs(s.rate))}%`, source: `${f.stocks.date} 종가 · 지연 시세 · 금융위원회`, urgent: false });
  if (on('weather') && f?.weather) { const w = f.weather; items.push({ title: `${w.city} 날씨 ${Math.round(w.temp)}° ${w.text}${w.pm10 != null ? ` · 미세먼지 ${w.pm10Grade ?? ''} ${w.pm10}㎍/㎥` : ''}`, source: '기상청·에어코리아', urgent: false }); }
  if (on('show')) for (const e of f?.shows?.items ?? []) items.push({ title: `${e.title}${e.place ? ` · ${e.place}` : ''}`, href: '#/events', source: e.source ?? '공연·행사', urgent: false });
  if (on('ad')) for (const a of f?.ads ?? []) items.push({ title: a.title, href: a.url, source: '광고', urgent: false });
  return items;
}
