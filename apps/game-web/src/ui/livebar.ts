/**
 * 맨 위 실시간 줄: 흐르는 소식(관리자 공지 + 인터넷 뉴스 제목 + 공연) + 날씨·미세먼지·공연 칩.
 * 서버 GET /v1/feed/live 가 뉴스 제목·링크(RSS/공개 API), 날씨(기상청), 미세먼지(에어코리아), 공연(KOPIS)을 캐시해 준다.
 * 저작권: 기사 본문·사진은 가져오지 않고 제목·출처·원문 링크만 보여 준다.
 * 서버가 아직 없거나 실패하면 관리자 공지만 흐르고 칩은 숨는다.
 */
import { api } from '../api/index.ts';
import { mountTicker, type NewsItem } from '../news/ticker.ts';
import { art, type ArtKey } from './art.ts';
import { h } from './dom.ts';

export interface LiveFeed {
  updatedAt: string;
  news: { title: string; url: string; source: string; at?: string | null }[];
  weather: { city: string; temp: number; sky: 'sun' | 'cloud' | 'rain' | 'snow'; text: string; pm10?: number | null; pm10Grade?: string | null } | null;
  shows: { count: number; items: { title: string; place: string; url?: string | null }[] } | null;
}

let feed: Promise<LiveFeed | null> | null = null, at = 0;
/** 5분 캐시 (화면을 옮겨도 다시 부르지 않음) */
export function liveFeed(): Promise<LiveFeed | null> {
  if (!feed || Date.now() - at > 300_000) { at = Date.now(); feed = api.raw<LiveFeed>('GET', '/v1/feed/live').catch(() => null); }
  return feed;
}

export const liveBar = h('div', { class: 'xbar__tick-host' });
mountTicker(liveBar, {
  label: 'LIVE',
  load: async () => {
    const [notice, f] = await Promise.all([api.news().catch(() => ({ on: false, items: [] as NewsItem[] })), liveFeed()]);
    const items: NewsItem[] = [...(notice.on ? notice.items : [])];
    for (const n of f?.news ?? []) items.push({ title: n.title, href: n.url, source: n.source, urgent: false, at: n.at ?? null });
    for (const s of (f?.shows?.items ?? []).slice(0, 4)) items.push({ title: `🎭 ${s.title} · ${s.place}`, href: s.url ?? '#/events', source: '공연', urgent: false });
    return { on: items.length > 0, speed: 'normal', items };
  },
});

/** 홈 전용: 날씨·미세먼지·이번 주 공연 칩 */
export function liveChips(): HTMLElement {
  const box = h('div', { class: 'xbar__chips', hidden: true });
  const chip = (ic: ArtKey, label: string, value: string, href?: string) =>
    h(href ? 'a' : 'div', { class: 'xchip', href }, art(ic, 28), h('span', {}, label), h('b', {}, value));
  void liveFeed().then((f) => {
    if (!f || (!f.weather && !f.shows)) return;
    const w = f.weather;
    box.replaceChildren(
      w ? chip(w.sky, `${w.city} · 지금`, `${Math.round(w.temp)}° ${w.text}`) : chip('sun', '날씨', '준비 중'),
      w?.pm10 != null ? chip('air', '미세먼지', `${w.pm10Grade ?? ''} ${w.pm10}㎍`.trim()) : chip('air', '미세먼지', '-'),
      chip('show', '이번 주 공연', f.shows ? `${f.shows.count.toLocaleString('ko-KR')}건` : '-', '#/events'));
    box.hidden = false;
  });
  return box;
}
