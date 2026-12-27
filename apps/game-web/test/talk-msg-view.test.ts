import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstUnread, mediaKind, splitLinks } from '../src/talk/msg-view.ts';

test('메시지 속 주소만 링크로 나눈다', () => {
  assert.deepEqual(splitLinks('봐요 https://a.kr/x?y=1. 좋아요'), [{ text: '봐요 ' }, { text: 'https://a.kr/x?y=1', href: 'https://a.kr/x?y=1' }, { text: '. 좋아요' }]);
  assert.deepEqual(splitLinks('(https://a.kr/b_(c))').map((x) => x.text), ['(', 'https://a.kr/b_(c)', ')']);
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'http://', '그냥 글']) assert.ok(splitLinks(bad).every((x) => !x.href), bad);
  assert.equal(splitLinks('https://a.kr 와 http://b.kr').map((x) => x.text).join(''), 'https://a.kr 와 http://b.kr');
});
test('재생할 수 있는 형식만 동영상·음성', () => {
  assert.equal(mediaKind('video/mp4'), 'video'); assert.equal(mediaKind('audio/ogg; codecs=opus'), 'audio');
  for (const x of ['text/html', 'image/svg+xml', 'video/x-msvideo', '']) assert.equal(mediaKind(x), null);
});
test('여기까지 읽음: 내 글과 그 방에서 읽은 글은 건너뛴다', () => {
  const m = (read: number, other = read) => [{ id: 'a', sender: 'x', ts: 1, read }, { id: 'b', sender: 'me', ts: 3, read }, { id: 'c', sender: 'x', ts: 4, read: other }];
  assert.equal(firstUnread(m(2), 'me'), 'c'); assert.equal(firstUnread(m(4), 'me'), ''); assert.equal(firstUnread(m(0), 'me'), '');
  assert.equal(firstUnread(m(9, 2), 'me'), 'c'); // 합쳐 보여 주는 다른 방의 안 읽은 글
});
