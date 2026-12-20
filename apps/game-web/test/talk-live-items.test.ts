import { test } from 'node:test';
import assert from 'node:assert/strict';
import { talkLiveItems } from '../src/ui/talk-live-items.ts';

test('톡 한 줄 소식은 긴급 공지와 실제 날씨·행사·새 소식을 표시한다', () => {
  const items = talkLiveItems([{ title: '긴급 안내', source: '관리자', urgent: true }], {
    updatedAt: '2026-12-19T00:00:00Z', news: [{ title: '복제하지 않는 검색 결과', url: 'https://example.test', source: '신문' }],
    open: [{ title: '공개 소식', url: 'https://news.seoul.go.kr/1', source: '서울시 문화' }],
    currents: [{ title: '실제 기사', url: 'https://news.example/article', source: 'news.example' }],
    weather: { city: '서울', temp: 2, sky: 'cloud', text: '흐림' },
    shows: { count: 1, items: [{ title: '축제', place: '서울', source: '한국관광공사' }] },
  });
  assert.equal(items[0]?.urgent, true);
  assert.ok(items.some((i) => i.title.includes('서울 날씨 2°')));
  assert.ok(items.some((i) => i.title === '축제 · 서울' && i.href === '#/events'));
  assert.ok(items.some((i) => i.title === '공개 소식' && i.href === 'https://news.seoul.go.kr/1' && i.source === '서울시 문화'));
  assert.equal(items.some((i) => i.source === '네이버 바로가기'), false);
  assert.ok(items.some((i) => i.title === '실제 기사' && i.href === 'https://news.example/article' && i.source === 'news.example · Currents'));
  assert.equal(items.some((i) => i.title === '복제하지 않는 검색 결과'), false);
});

test('피드가 없어도 실제로 존재하지 않는 속보나 날씨를 만들지 않는다', () => {
  const items = talkLiveItems([], null);
  assert.equal(items.length, 2);
  assert.ok(items.every((i) => !i.urgent && i.source === '네이버 바로가기'));
});
