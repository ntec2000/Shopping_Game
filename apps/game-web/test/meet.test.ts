import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROOM_EVENT } from '../src/talk/app/calendar.ts';
import { sharedOf, type Msg, type Room } from '../src/talk/matrix.ts';
import { MEET, meetState, newMeet, readMeet, settled, staleMeets } from '../src/talk/meet-data.ts';
import { roomEvents } from '../src/talk/remind.ts';

const NOW = 1_800_000_000_000, H = 3_600_000, A = '@a:t', B = '@b:t', x = newMeet({ id: 'm1', title: ' 의자  거래 ', start: NOW + H, place: ' 역  앞 ' }, NOW);
const room = (a: object | null, b: object | null) => ({ id: '!r:t', invite: false, state: new Map([[A, a], [B, b]].filter(([, v]) => v).map(([u, v]) => [`${ROOM_EVENT}|${u}`, { event_id: '$1', sender: u, type: ROOM_EVENT, origin_server_ts: NOW, content: { items: { m1: v } } }])) }) as unknown as Room;
const plan = { ...x, kind: 'meetup', remind: [60, 10], meet: true }, yes = { meet: 'yes', start: x.start, place: x.place };
const inCalendar = (r: Room) => roomEvents({ rooms: new Map([[r.id, r]]) } as never).length;

test('약속: 둘 다 좋다고 한 것만 정해지고 달력에 들어간다', () => {
  const cases: [object | null, object | null, string, number][] = [[plan, null, 'wait', 0], [plan, yes, 'yes', 1], [plan, { ...yes, meet: 'no' }, 'no', 0], [null, yes, 'gone', 0], [null, null, 'gone', 0]];
  for (const [a, b, want, n] of cases) { const r = room(a, b); assert.equal(meetState(r, x, A, NOW), want); assert.equal(inCalendar(r), n, want); }
  assert.equal(meetState(room(plan, yes), x, A, NOW + 2 * H), 'past');
});
test('약속: 답한 뒤 시각이나 장소를 몰래 바꾸면 정해진 약속이 아니다', () => {
  for (const change of [{ start: x.start + H }, { place: '다른 곳' }]) { const r = room({ ...plan, ...change }, yes); assert.equal(inCalendar(r), 0); assert.equal(meetState(r, x, A, NOW), 'gone'); }
  const r = room(plan, { ...yes, start: 1 }); assert.equal(meetState(r, x, A, NOW), 'wait'); assert.ok(!sharedOf(r, ROOM_EVENT).some((e) => settled(r, e)));
});
test('약속: 틀린 입력을 막고 오래된 것만 치운다', () => {
  assert.deepEqual([x.title, x.place], ['의자 거래', '역 앞']);
  for (const bad of [{ start: NOW }, { start: NaN }, { start: NOW + 366 * 24 * H }, { place: '  ' }, { title: ' ' }]) assert.throws(() => newMeet({ ...x, ...bad }, NOW));
  const msg = (v: unknown) => ({ id: '$m', sender: A, body: '', ts: NOW, content: { [MEET]: v } }) as Msg;
  assert.deepEqual(readMeet(msg(x)), x); for (const bad of [null, 3, {}, { ...x, start: '1' }, { ...x, title: 'x'.repeat(61) }]) assert.equal(readMeet(msg(bad)), null);
  assert.deepEqual(staleMeets(room(plan, yes), A, NOW + 2 * H), []); assert.deepEqual(staleMeets(room(plan, yes), A, NOW + 32 * 24 * H), ['m1']);
});
