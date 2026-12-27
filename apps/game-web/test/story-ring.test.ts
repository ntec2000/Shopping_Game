import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, pastRing, readSeen, rings, startAt } from '../src/talk/story-ring.ts';
import { STORY } from '../src/talk/kit/feed.ts';

const now = 1_800_000_000_000, post = (id: string, sender: string, ago: number, photos: string[] = []) => ({ event_id: id, sender, type: 'm.room.message', origin_server_ts: now - ago, content: { msgtype: 'm.text', body: id, [STORY]: { photos: photos.map((url) => ({ url })) } } });
test('스토리 줄: 24시간 안의 글만, 안 본 친구가 먼저, 사진마다 한 장', () => {
  const rooms = [{ roomId: '!a', owner: '@a:x', events: [post('a1', '@a:x', 3000, ['mxc://x/1', 'mxc://x/2']), post('a0', '@a:x', DAY + 1)] }, { roomId: '!b', owner: '@b:x', events: [post('b1', '@b:x', 9000), post('b2', '@b:x', 8000)] }, { roomId: '!b2', owner: '@b:x', events: [post('b3', '@b:x', 7000)] }, { roomId: '!c', owner: '@c:x', events: [post('c0', '@c:x', DAY * 2)] }];
  const seen = { '@a:x': now - 3000, '@b:x': now - 9000 }, r = rings(rooms, seen, now);
  assert.deepEqual(r.map((x) => [x.owner, x.fresh, x.slides.length]), [['@b:x', 2, 3], ['@a:x', 0, 2]]);
  assert.deepEqual(r[0]!.slides.map((s) => s.item.id), ['b1', 'b2', 'b3']);
  assert.equal(startAt(r[0]!, seen), 1); assert.equal(startAt(r[1]!, seen), 0);
});
test('본 기록: 하루 지난 것과 이상한 값은 버린다', () => {
  assert.deepEqual(readSeen({ at: { '@a:x': now - 5, '@b:x': now - DAY, '@c:x': 'x', '@d:x': now + DAY } }, now), { '@a:x': now - 5 });
  assert.deepEqual(readSeen(undefined, now), {}); assert.deepEqual(readSeen({ at: null }, now), {});
});
test('오늘 글이 없는 친구: 지난 사진만 새것부터 보여 주고, 사진이 없으면 비운다', () => {
  const r = pastRing({ roomId: '!a', owner: '@a:x', events: [post('old', '@a:x', DAY * 9, ['mxc://x/1']), post('text', '@a:x', DAY * 3), post('new', '@a:x', DAY * 2, ['mxc://x/2']), post('guest', '@z:x', DAY * 2, ['mxc://x/3'])] })!;
  assert.deepEqual([r.fresh, r.slides.map((s) => s.item.id)], [0, ['new', 'old']]);
  assert.equal(pastRing({ roomId: '!a', owner: '@a:x', events: [post('text', '@a:x', DAY * 3)] }), null);
});
