import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARTICLE, canShare, repostNote, repostOf, repostPost } from '../src/talk/app/blog.ts';
import { feed, STORY } from '../src/talk/kit/feed.ts';
import { eventOf, targetOf, actOf } from '../src/talk/earn-data.ts';
import { feels } from '../src/pages/post-count.ts';
import { noteContent, readNote } from '../src/talk/kit/note.ts';
import type { TEvent } from '../src/talk/kit/event.ts';
const ev = (id: string, sender: string, content: Record<string, unknown>, type = 'm.room.message', ts = 1): TEvent => ({ event_id: id, sender, type, origin_server_ts: ts, content }) as TEvent;
const like = (id: string, sender: string, key: string, ts = 1) => ev(id, sender, { 'm.relates_to': { rel_type: 'm.annotation', event_id: '$p', key } }, 'm.reaction', ts);
test('리포스트는 원글의 자리만 담고, 원글 글자를 고쳐 담을 수 없다', () => {
  const c = repostPost('좋은 글이에요', { roomId: '!r:x', eventId: '$p' }, '원래 제목'), e = ev('$q', '@a:x', c);
  assert.deepEqual(repostOf(e), { roomId: '!r:x', eventId: '$p' }); assert.equal(repostNote(c.body), '좋은 글이에요'); assert.equal(repostNote(repostPost('', { roomId: '!r:x', eventId: '$p' }, '제목').body), '');
  assert.deepEqual(Object.keys(c[ARTICLE] as object).sort(), ['kind', 'repost', 'title']); assert.equal(repostOf(ev('$z', '@a:x', { [ARTICLE]: { repost: { roomId: 'x', eventId: '<b>' } } })), undefined);
  assert.equal(canShare(ev('$p', '@b:x', { [ARTICLE]: { membersOnly: true } }), true), true); assert.equal(canShare(ev('$p', '@b:x', { [ARTICLE]: { membersOnly: true } }), false), false); assert.equal(canShare(ev('$p', '@b:x', { [ARTICLE]: { anonymous: true } }), true), false);
});
test('반응은 한 사람 하나, 리포스트 표시는 반응 수에 세지 않는다', () => {
  const evs = [ev('$p', '@o:x', { body: '글', [STORY]: {} }), like('$1', '@a:x', '❤️', 1), like('$2', '@a:x', '👏', 2), like('$3', '@b:x', 'repost', 3)], f = feels(evs, '$p', '@a:x');
  assert.equal(f.total, 1); assert.equal(f.count.get('👏'), 1); assert.equal(feed([{ roomId: '!s:x', owner: '@o:x', events: evs }])[0]!.likes, 1);
});
test('포인트: 같은 글의 반응은 글마다 한 번으로 묶이고, 리포스트는 나눔으로 센다', () => {
  assert.equal(targetOf('m.reaction', like('$1', '@a:x', '❤️').content), '$p'); assert.equal(eventOf('m.reaction', like('$1', '@a:x', 'repost').content), null);
  const c = { ...repostPost('', { roomId: '!r:x', eventId: '$p' }, '제목'), [STORY]: { short: true } }; assert.deepEqual(eventOf('m.room.message', c), { kind: 'share' }); assert.equal(targetOf('m.room.message', c), '$p'); assert.equal(actOf('m.room.message', c), null);
});
test('한 줄 메모는 24시간만 보인다', () => { const n = noteContent('  오늘   쉬어요 ', 1e12); assert.deepEqual(readNote(n, 1e12 + 1000), { text: '오늘 쉬어요', at: 1e12 }); assert.equal(readNote(n, 1e12 + 86_400_001), null); assert.equal(readNote({}, 1), null); });
