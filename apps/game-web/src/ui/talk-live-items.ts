import { tr } from './dom.ts';
import { feedItems, type TickKind } from './live-items.ts';
import type { NewsItem } from '../news/ticker.ts';
import type { LiveFeed } from './livebar.ts';

/** 네이버 기사를 복제하지 않고 해당 서비스의 뉴스 페이지로 이동한다. */
export function talkLiveItems(notices: NewsItem[], feed: LiveFeed | null, off: readonly TickKind[] = []): NewsItem[] {
  const items = feedItems(notices, feed && { ...feed, news: [] }, off);
  if (!off.includes('news')) items.push(
    { title: tr('최신 뉴스 보기'), href: 'https://news.naver.com/', source: tr('네이버 바로가기'), urgent: false },
    { title: tr('연예 뉴스 보기'), href: 'https://entertain.naver.com/', source: tr('네이버 바로가기'), urgent: false },
  );
  return items;
}
