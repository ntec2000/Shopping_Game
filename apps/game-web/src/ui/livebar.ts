/**
 * 맨 위 실시간 줄: 흐르는 소식(관리자 공지 + 인터넷 뉴스 제목 + 공연) + 날씨·미세먼지·공연 칩.
 * 서버 GET /v1/feed/live 가 뉴스 제목·링크(RSS/공개 API), 날씨(기상청), 미세먼지(에어코리아), 공연(KOPIS)을 캐시해 준다.
 * 저작권: 기사 본문·사진은 가져오지 않고 제목·출처·원문 링크만 보여 준다.
 * 서버가 아직 없거나 실패하면 관리자 공지만 흐르고 칩은 숨는다.
 */
import { api } from '../api/index.ts';
import { mountTicker, type NewsItem } from '../news/ticker.ts';
import { art, type ArtKey } from './art.ts';
import { liveNow, mmss, nextAuctionMs } from './live-time.ts';
import { h, tr } from './dom.ts';
import { talkLiveItems } from './talk-live-items.ts';

export interface LiveFeed {
  updatedAt: string;
  news: { title: string; url: string; source: string; at?: string | null }[];
  currents?: { title: string; url: string; source: string; at?: string | null }[] | null;
  weather: { city: string; temp: number; sky: 'sun' | 'cloud' | 'rain' | 'snow'; text: string; pm10?: number | null; pm10Grade?: string | null } | null;
  shows: { count: number; items: { title: string; place: string; source?: string; url?: string | null }[] } | null;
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
    if (f?.weather) {
      const w = f.weather;
      items.push({ title: `${w.city} 날씨 ${Math.round(w.temp)}° ${w.text}${w.pm10 != null ? ` · 미세먼지 ${w.pm10Grade ?? ''} ${w.pm10}㎍/㎥` : ''}`, source: '기상청·에어코리아', urgent: false });
    }
    for (const event of f?.shows?.items ?? []) items.push({ title: `${event.title}${event.place ? ` · ${event.place}` : ''}`, href: '#/events', source: event.source ?? '공연·행사', urgent: false });
    return { on: items.length > 0, speed: 'normal', items };
  },
});

/** 톡 목록의 한 줄 소식: 공지, 날씨, 행사, 뉴스 제목. 톡 목록을 처음 열 때 만든다 */
let talkBar: HTMLElement | undefined;
export function talkLiveBar(): HTMLElement {
  if (talkBar) return talkBar;
  talkBar = h('div', { class: 'xbar__tick-host' });
  mountTicker(talkBar, { label: '소식', load: async () => {
    const [notice, f] = await Promise.all([api.news().catch(() => ({ on: false, items: [] as NewsItem[] })), liveFeed()]);
    return { on: true, speed: 'normal', items: talkLiveItems(notice.on ? notice.items : [], f) };
  } });
  return talkBar;
}

/** 다음 실시간 경매까지 남은 시간 칩 */
function clockChip(): HTMLElement {
  const v = h('b', { class: 'num' }), el = h('a', { class: 'xchip', href: '#/live' }, art('auction', 28), h('span', {}, '다음 경매'), v);
  const tick = () => { if (!el.isConnected && el.dataset.on) { clearInterval(t); return; } el.dataset.on = '1'; v.textContent = tr(liveNow() ? '진행 중' : mmss(nextAuctionMs())); };
  const t = setInterval(tick, 1000); tick(); return el;
}
/** 홈 전용: 날씨·미세먼지·다음 경매 칩 (공연 정보는 v14에서 뺌) */
export function liveChips(): HTMLElement {
  const box = h('div', { class: 'xbar__chips', hidden: true });
  const chip = (ic: ArtKey, label: string, value: string, href?: string) =>
    h(href ? 'a' : 'div', { class: 'xchip', href }, art(ic, 28), h('span', {}, label), h('b', {}, value));
  void liveFeed().then((f) => {
    if (!f || !f.weather) return;
    const w = f.weather;
    box.replaceChildren(
      w ? chip(w.sky, `${w.city} · 지금`, `${Math.round(w.temp)}° ${w.text}`) : chip('sun', '날씨', '준비 중'),
      w?.pm10 != null ? chip('air', '미세먼지', `${w.pm10Grade ?? ''} ${w.pm10}㎍`.trim()) : chip('air', '미세먼지', '-'),
      clockChip());
    box.hidden = false;
  });
  return box;
}
