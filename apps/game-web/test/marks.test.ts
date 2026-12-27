import test from 'node:test';
import assert from 'node:assert/strict';
import { clubRole, dText, nearest, readMark } from '../src/talk/marks-data.ts';
import type { Room } from '../src/talk/matrix.ts';


const now = Date.parse('2026-12-25T03:00:00Z');
test('친구 이름 옆 디데이: 가장 가까운 날 하나, 지난 날은 숨긴다', () => {
  assert.deepEqual(nearest({ m: 12, d: 28 }, [], [], now), { left: 3, title: '생일', birth: true });
  assert.equal(nearest({ m: 12, d: 25 }, [], [], now)!.left, 0);
  assert.ok(nearest({ m: 12, d: 24 }, [], [], now)!.left > 360, '어제 생일은 내년으로');
  assert.equal(nearest(undefined, [], [], now), null);
  assert.equal(dText(0), 'D-day'); assert.equal(dText(3), 'D-3');
});
test('서버가 준 계급 표시만 받는다', () => {
  assert.deepEqual(readMark({ rank: 5, admin: true, shop: 'owner', points: 9 }), { rank: 5, admin: true, shop: 'owner' });
  assert.deepEqual(readMark({ rank: 18, admin: 1, shop: 'boss' }), { rank: 18 });
  for (const bad of [null, 3, {}, { rank: -1 }, { rank: 19 }, { rank: 1.5 }]) assert.equal(readMark(bad), null);
});
test('방장과 운영진은 함께 있는 모임의 권한으로만 정한다', () => {
  const join = { name: 'x', membership: 'join' }, room = (p: number, o: Partial<Room> = {}) => ({ id: '!s', title: '산책 모임', members: { '@me:x': join, '@a:x': join, '@b:x': join }, invite: false, encrypted: false, state: new Map<string, unknown>([['m.room.create|', { content: { type: 'm.space' } }], ['m.room.power_levels|', { content: { users: { '@a:x': p } } }]]), ...o }) as unknown as Room;
  assert.deepEqual(clubRole([room(100)], '@a:x', '@me:x'), { lead: true, room: '산책 모임' });
  assert.deepEqual(clubRole([room(50)], '@a:x', '@me:x'), { lead: false, room: '산책 모임' });
  assert.equal(clubRole([room(0)], '@a:x', '@me:x'), null);
  assert.equal(clubRole([room(100, { invite: true })], '@a:x', '@me:x'), null);
  assert.equal(clubRole([room(100)], '@c:x', '@me:x'), null, '그 모임에 없는 사람');
});
