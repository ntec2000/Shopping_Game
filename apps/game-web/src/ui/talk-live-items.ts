import { tr } from './dom.ts';
import type { NewsItem } from '../news/ticker.ts';
import type { LiveFeed } from './livebar.ts';

/** 네이버 기사를 복제하지 않고 해당 서비스의 뉴스 페이지로 이동한다. */
export function talkLiveItems(notices: NewsItem[], feed: LiveFeed | null): NewsItem[] {
  const items = [...notices];
  for (const n of feed?.currents ?? []) {
    items.push({ title: n.title, href: n.url, source: `${n.source} · Currents`, at: n.at ?? null, urgent: false });
  }
  if (feed?.weather) {
    const w = feed.weather;
    items.push({ title: `${w.city} 날씨 ${Math.round(w.temp)}° ${w.text}${w.pm10 != null ? ` · 미세먼지 ${w.pm10Grade ?? ''} ${w.pm10}㎍/㎥` : ''}`, source: '기상청·에어코리아', urgent: false });
  }
  for (const event of feed?.shows?.items ?? []) {
    items.push({ title: `${event.title}${event.place ? ` · ${event.place}` : ''}`, href: '#/events', source: event.source ?? '공연·행사', urgent: false });
  }
  items.push(
    { title: tr('최신 뉴스 보기'), href: 'https://news.naver.com/', source: tr('네이버 바로가기'), urgent: false },
    { title: tr('연예 뉴스 보기'), href: 'https://entertain.naver.com/', source: tr('네이버 바로가기'), urgent: false },
  );
  return items;
}
