/** 전국 공연·행사 — 서버(/v1/events)와 같은 모양. mock은 예시 데이터를 같은 규칙으로 거른다. */
export type EventKind = 'show' | 'festival';
export interface EventItem { id: string; src: string; kind: EventKind; title: string; place: string; region: string; genre: string; start: string; end: string; href: string | null }
export interface EventsFeed { on: boolean; sample?: boolean; updatedAt?: string; total?: number; items: EventItem[]; regions?: string[]; credits?: { name: string; href: string }[] }
export interface EventsQuery { region?: string; kind?: EventKind; from?: string; to?: string }

export const REGIONS = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];

/** 한국 시간 기준 YYYY-MM-DD */
export const kstDate = (t = Date.now()) => new Date(t + 9 * 3600_000).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => kstDate(Date.parse(`${d}T00:00:00+09:00`) + n * 86_400_000);
const dayDiff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** 진행 중 / D-n / 오늘 시작 */
export function badge(e: EventItem, today = kstDate()): string {
  if (e.start <= today) return e.end === today ? '오늘 끝' : '진행 중';
  const n = dayDiff(today, e.start);
  return n === 0 ? '오늘' : `D-${n}`;
}

export function filterEvents(items: EventItem[], q: EventsQuery, today = kstDate()): EventItem[] {
  const from = q.from ?? today, to = q.to ?? addDays(today, 30);
  return items.filter((e) => e.end >= from && e.start <= to && (!q.region || e.region === q.region) && (!q.kind || e.kind === q.kind))
    .sort((a, b) => (a.start > from ? a.start : from).localeCompare(b.start > from ? b.start : from) || a.title.localeCompare(b.title));
}

/** 링크는 https만 (서버도 한 번 더 거른다) */
export const safeHref = (u: string | null) => (u && /^https:\/\/[^\s"<>]{4,400}$/.test(u) ? u : null);
