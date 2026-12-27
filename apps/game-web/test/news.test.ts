import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readDesk } from '../src/talk/desk.ts';
import { newsFor, readNews, unreadNews } from '../src/talk/app/news.ts';
test('소식: 광고는 동의한 회원에게만, 안 읽은 수는 읽은 번호 다음부터', () => {
  const list = readDesk({ notices: [{ id: 4, title: '(광고) 할인', body: 'b', to: 'all', at: 4, kind: 'ad', link: 'javascript:1' }, { id: 3, title: 'c', body: 'b', to: 'shop', at: 3 }, { id: 2, title: 'b', body: 'b', to: 'all', at: 2, kind: 'news', img: 'mxc://a.b/c', link: '#/me' }, { id: 1, title: 'a', body: 'b', to: 'all', at: 1, img: 'https://x/y' }] }).notices;
  assert.deepEqual(newsFor(list, false).map((n) => n.id), [2, 1]); assert.deepEqual(newsFor(list, true).map((n) => n.id), [4, 2, 1]);
  assert.deepEqual([list[0]!.link, list[2]!.img, list[2]!.link, list[3]!.kind, list[3]!.img], [undefined, 'mxc://a.b/c', '#/me', 'notice', undefined]);
  assert.deepEqual([unreadNews(list, undefined), unreadNews([], undefined), unreadNews(list, 2), unreadNews(list, 9)], [1, 0, 2, 0]);
  assert.deepEqual(readNews({ seen: 'x', mute: 1 }), { mute: false }); assert.deepEqual(readNews({ seen: 3, mute: true }), { seen: 3, mute: true });
});
