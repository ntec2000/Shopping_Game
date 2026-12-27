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
import { feedItems, tickOff } from './live-items.ts';
import { TALK } from '../talk/flag.ts';
import { talkOnly } from './features.ts';
import { deskInfo } from '../talk/desk.ts';

export interface LiveFeed {
  updatedAt: string;
  news: { title: string; url: string; source: string; at?: string | null }[];
  currents?: { title: string; url: string; source: string; at?: string | null }[] | null;
  /** 톡 서버가 모은 정부·서울시 새 소식 (talk-api/news.php) */
  open?: { title: string; url: string; source: string; at?: string | null }[] | null;
  weather: { city: string; temp: number; sky: 'sun' | 'cloud' | 'rain' | 'snow'; text: string; pm10?: number | null; pm10Grade?: string | null } | null;
  /** 하루 늦은 종가. 공공데이터포털 금융위원회 */
  stocks?: { date: string; items: { name: string; price: number; rate: number }[] } | null;
  /** 광고주가 낸 글. 늘 '광고'로 표시한다 */
  ads?: { title: string; url: string }[] | null;
  shows: { count: number; items: { title: string; place: string; source?: string; url?: string | null }[] } | null;
}

/** 쇼핑 서버의 공지와, 톡 앱이면 총괄 관리자가 최근 14일 안에 올린 공지 */
async function notices(): Promise<NewsItem[]> {
  const [shop, desk] = await Promise.all([api.news().catch(() => ({ on: false, items: [] as NewsItem[] })), TALK ? deskInfo() : null]);
  return [...(desk?.notices ?? []).filter((n) => n.to === 'all' && n.kind !== 'ad' && n.at > Date.now() - 14 * 86_400_000).map((n) => ({ title: n.title, href: '#/notices', source: '공지', urgent: false })), ...(shop.on ? shop.items : [])];
}

let feed: Promise<LiveFeed | null> | null = null, at = 0;
/** 톡 앱은 쇼핑 서버가 없어도 톡 서버의 새 소식과 날씨를 쓴다 */
async function loadFeed(): Promise<LiveFeed | null> {
  const [shop, talk] = await Promise.all([api.raw<LiveFeed>('GET', '/v1/feed/live').catch(() => null),
    TALK ? fetch('/talk-api/news.php', { credentials: 'omit', signal: AbortSignal.timeout(15000) }).then(async (r) => r.ok ? await r.json() as LiveFeed : null).catch(() => null) : null]);
  if (!talk || !Array.isArray(talk.news)) return shop;
  return { ...(shop ?? { updatedAt: talk.updatedAt, news: [], shows: null }), open: talk.news, weather: shop?.weather ?? talk.weather };
}
/** 5분 캐시 (화면을 옮겨도 다시 부르지 않음) */
export function liveFeed(): Promise<LiveFeed | null> {
  if (!feed || Date.now() - at > 300_000) { at = Date.now(); feed = loadFeed(); }
  return feed;
}

export const liveBar = h('div', { class: 'xbar__tick-host' });
const shopTick = mountTicker(liveBar, {
  label: 'LIVE',
  load: async () => {
    const [notice, f] = await Promise.all([notices(), liveFeed()]);
    const items = talkOnly() ? notice : feedItems(notice, f, tickOff());
    return { on: items.length > 0, speed: 'normal', items };
  },
});

/** 톡 목록의 한 줄 소식: 공지, 날씨, 행사, 뉴스 제목. 톡 목록을 처음 열 때 만든다 */
let talkBar: HTMLElement | undefined, talkTick: { refresh(): Promise<void> } | undefined;
addEventListener('kkb-ticker', () => { void shopTick.refresh(); void talkTick?.refresh(); });
export function talkLiveBar(): HTMLElement {
  if (talkBar) return talkBar;
  const bar = talkBar = h('div', { class: 'xbar__tick-host', 'data-wait': '1' }); // 소식을 받는 동안 자리를 비워 둔다. 늦게 끼어들면 본문이 아래로 밀린다
  talkTick = mountTicker(talkBar, { label: '소식', load: async () => {
    const [notice, f] = await Promise.all([notices(), liveFeed()]).finally(() => delete bar.dataset.wait);
    return { on: true, speed: 'normal', items: talkOnly() ? notice : talkLiveItems(notice, f, tickOff()) };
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
      w ? chip(w.sky, `${w.city} · 지금`, `${Math.round(w.temp)}° ${w.text}`) : chip('sun', '날씨', '업데이트 중'),
      w?.pm10 != null ? chip('air', '미세먼지', `${w.pm10Grade ?? ''} ${w.pm10}㎍`.trim()) : chip('air', '미세먼지', '-'),
      clockChip());
    box.hidden = false;
  });
  return box;
}
