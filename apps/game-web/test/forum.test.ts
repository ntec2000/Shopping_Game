import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readSubs, shortTime, sift, SIEVE, tally, TOPICS, type Item } from '../src/talk/app/forum.ts';
import { eventOf } from '../src/talk/earn-data.ts';
import type { TEvent } from '../src/talk/kit/event.ts';
const re = (id: string, sender: string, to: string, key: string): TEvent => ({ event_id: id, sender, type: 'm.reaction', origin_server_ts: 1, content: { 'm.relates_to': { rel_type: 'm.annotation', event_id: to, key } } }) as TEvent;
const now = Date.UTC(2026, 11, 24, 12), it = (id: string, o: Partial<Item> = {}): Item => ({ id, ts: now - 1000, title: id, text: '', topic: '', tags: [], sender: '@a:x', up: 0, comments: 0, photo: false, video: false, mine: false, friend: false, read: false, pin: 0, ...o });
test('추천은 한 사람 한 번, 하트도 추천으로, 반대한 사람은 추천에서 빠진다', () => {
  const t = tally([re('1', '@a:x', '$p', '▲'), re('2', '@a:x', '$p', '❤️'), re('3', '@b:x', '$p', '▼'), re('4', '@b:x', '$p', '❤️'), re('5', '@c:x', '$p', 'repost')], '@a:x')('$p');
  assert.deepEqual([t.up, t.down, t.voted, t.mine.length], [1, 1, '▲', 1]); assert.equal(eventOf('m.reaction', re('3', '@b:x', '$p', '▼').content), null);
});
test('공지는 위에 따로, 인기글은 이레 안에 반응이 있는 글만', () => {
  const l = [it('a', { up: 1 }), it('b', { up: 9, ts: now - 8 * 86_400_000 }), it('c'), it('n', { pin: 1 })], all = sift(l, SIEVE, now), hot = sift(l, { ...SIEVE, tab: 'hot' }, now);
  assert.deepEqual(all.notices.map((x) => x.id), ['n']); assert.deepEqual(all.posts.map((x) => x.id), ['a', 'c', 'b']); assert.deepEqual(hot.posts.map((x) => x.id), ['a']);
  assert.deepEqual(sift(l, { ...SIEVE, order: 'up' }, now).posts.map((x) => x.id), ['b', 'a', 'c']); assert.equal(sift(l, { ...SIEVE, hideNotice: true }, now).notices.length, 0);
});
test('주제, 구독, 찾기, 거르기', () => {
  const l = [it('a', { tags: ['유머'], photo: true }), it('b', { tags: ['정보'], friend: true }), it('c', { read: true, text: '볼링 이야기' })], ids = (s: Partial<typeof SIEVE>) => sift(l, { ...SIEVE, ...s }, now).posts.map((x) => x.id).join('');
  assert.equal(ids({ topic: '유머' }), 'a'); assert.equal(ids({ tab: 'sub', subs: ['유머'] }), 'ab'); assert.equal(ids({ q: '볼링' }), 'c'); assert.equal(ids({ photo: true }), 'a'); assert.equal(ids({ unread: true }), 'ab');
  assert.equal(new Set(TOPICS).size, 24); assert.deepEqual(readSubs({ subs: ['유머', 3, '유머'] }), ['유머']); assert.deepEqual(readSubs(null), []);
});
test('시각은 짧게', () => { const ago = (n: number) => `${n}분 전`, t = new Date(2026, 11, 24, 20, 30).getTime(); assert.equal(shortTime(t - 120_000, t, ago), '2분 전'); assert.equal(shortTime(t - 2 * 3_600_000, t, ago), '18:30'); assert.equal(shortTime(new Date(2026, 5, 12).getTime(), t, ago), '06-12'); assert.equal(shortTime(new Date(2025, 5, 12).getTime(), t, ago), '2025-06-12'); });
