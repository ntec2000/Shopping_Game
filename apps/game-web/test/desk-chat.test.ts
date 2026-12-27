import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askDesk, deskRooms, deskSeen, deskState, DESKCHAT } from '../src/talk/desk-chat.ts';
import { readDesk } from '../src/talk/desk.ts';
import { applySync, type MatrixClient, type Rooms, type SyncRes } from '../src/talk/matrix.ts';
import { collect } from '../src/talk/alerts.ts';
import { readQuick } from '../src/talk/quick-data.ts';

const ME = '@me:t', OP = '@help:t', X = '@x:t', S = { user: OP, days: 180, hours: '' };
let n = 0;
const ev = (type: string, sender: string, content: object, at: number, state_key?: string) => ({ type, sender, origin_server_ts: at, event_id: `$${++n}`, content, ...(state_key !== undefined && { state_key }) });
const say = (who: string, at: number) => ev('m.room.message', who, { msgtype: 'm.text', body: '글' }, at), end = (who: string, at: number) => ev(DESKCHAT, who, { done: true }, at, '');
const room = (maker: string, people: string[], events: object[] = [], unread = 0) => ({ timeline: { events: [ev('m.room.create', maker, { 'com.kkakkabatalk.kind': 'deskchat' }, 1, ''), ...people.map((u) => ev('m.room.member', u, { membership: 'join', displayname: u }, 1, u)), ...events] }, unread_notifications: { notification_count: unread } });
const sync = (join: Record<string, object>) => { const rooms: Rooms = new Map(); applySync(rooms, { next_batch: 's', rooms: { join } } as unknown as SyncRes); return rooms; };

test('상담 계정은 서버가 준 값이 모두 맞을 때만 쓴다', () => {
  assert.deepEqual(readDesk({ support: { user: OP, days: 90, hours: ' 평일 ' } }).support, { user: OP, days: 90, hours: '평일' });
  for (const bad of [null, {}, { user: OP }, { user: OP, days: 0 }, { user: OP, days: 366 }, { user: OP, days: 1.5 }, { user: 'help', days: 30 }, { user: '@a b:t', days: 30 }]) assert.equal(readDesk({ support: bad }).support, null);
});
test('운영자 표시는 서버가 알려 준 계정과 둘만 있는 방에만', () => {
  const r = sync({ ok: room(ME, [ME, OP]), three: room(ME, [ME, OP, X]), fraud: room(X, [X, ME]), old: room(ME, [ME, X]), self: room(OP, [OP, ME]) }), see = (id: string, s: typeof S | null | undefined = S) => deskSeen(r.get(id)!, ME, s);
  assert.equal(see('ok'), 'ok'); assert.equal(see('three'), 'fake'); assert.equal(see('fraud'), 'fake'); assert.equal(see('old'), 'off'); assert.equal(see('self'), 'fake', '상담은 회원만 연다');
  assert.equal(see('ok', null), 'off'); assert.equal(deskSeen(r.get('ok')!, ME, undefined), 'check'); assert.equal(deskSeen(r.get('ok')!, OP, S), 'ok');
});
test('답을 기다리는 상담, 끝낸 상담, 다시 쓴 상담', () => {
  const r = sync({ new: room(ME, [ME, OP]), wait: room(ME, [ME, OP], [say(ME, 10)]), said: room(ME, [ME, OP], [say(ME, 10), say(OP, 20)]), done: room(ME, [ME, OP], [say(ME, 10), end(OP, 20)]), again: room(ME, [ME, OP], [say(ME, 10), end(OP, 20), say(ME, 30)]) });
  for (const [id, want] of Object.entries({ new: 'new', wait: 'wait', said: 'said', done: 'done', again: 'wait' })) assert.equal(deskState(r.get(id)!), want, id);
});
test('답할 상담이 먼저, 그중 오래 기다린 것이 먼저. 가짜 방은 빠진다', () => {
  const rooms = sync({ late: room(ME, [ME, OP], [say(ME, 50)]), done: room(X, [X, OP], [say(X, 90), say(OP, 95)]), first: room(X, [X, OP], [say(X, 20)]), three: room(X, [X, OP, ME], [say(X, 5)]) });
  assert.deepEqual(deskRooms({ rooms, session: { userId: OP } } as unknown as MatrixClient, S).map((r) => r.id), ['first', 'late', 'done']);
});
test('상담 톡 열기: 지우는 날수를 방에 적고, 열어 둔 방이 있으면 이어 쓴다', async () => {
  const run = async (rooms: Rooms) => { const did: [string, unknown][] = [];
    const c = { session: { userId: ME }, rooms, call: async (_m: string, p: string, b: unknown) => { did.push([p, b]); return { room_id: 'made' }; }, seen: async () => undefined, setState: async (id: string, t: string, v: unknown) => { did.push([`${id} ${t}`, v]); }, event: async (id: string, _t: string, v: unknown) => { did.push([`${id} msg`, v]); } };
    return { id: await askDesk(c as unknown as MatrixClient, S, '도와주세요', 't1'), did }; };
  const made = await run(sync({ fraud: room(X, [X, ME]) })); assert.equal(made.id, 'made');
  const q = made.did[0]![1] as { invite: string[]; initial_state: unknown[] }; assert.deepEqual(q.invite, [OP]); assert.deepEqual(q.initial_state, [{ type: 'm.room.retention', state_key: '', content: { max_lifetime: 180 * 86_400_000 } }]);
  const again = await run(sync({ mine: room(ME, [ME, OP], [ev('m.room.retention', ME, { max_lifetime: 1 }, 2, '')]) })); assert.equal(again.id, 'mine'); assert.deepEqual(again.did.map(([k]) => k), ['mine m.room.retention', 'mine msg']);
});
test('상담 톡과 매장 톡의 안 읽은 글도 알림에 모인다', () => {
  const rooms = sync({ desk: room(ME, [ME, OP], [say(OP, 10)], 1) });
  assert.deepEqual(collect({ session: { userId: ME }, rooms } as unknown as MatrixClient, 20).map((a) => a.kind), ['msg']);
});
test('자주 쓰는 답: 틀린 값과 겹친 것은 빼고 20개까지', () => {
  assert.deepEqual(readQuick(undefined), []); assert.deepEqual(readQuick({ list: ['가', '가', ' ', 3, '나'] }), ['가', '나']);
  assert.equal(readQuick({ list: Array.from({ length: 30 }, (_, i) => `답${i}`) }).length, 20);
});
