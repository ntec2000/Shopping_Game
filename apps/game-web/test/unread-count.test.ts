import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applySync, readers, unreadBy, type Rooms, type SyncRes } from '../src/talk/matrix.ts';

const ME = '@me:t', A = '@a:t', B = '@b:t', C = '@c:t', LATE = '@late:t';
const member = (who: string, membership: string, ts: number) => ({ type: 'm.room.member', state_key: who, sender: who, origin_server_ts: ts, content: { membership, displayname: who.slice(1, 2) } });
const img = (id: string, ts: number) => ({ type: 'm.room.message', event_id: id, sender: ME, origin_server_ts: ts, content: { msgtype: 'm.image', body: 'p.jpg', url: 'mxc://t/x', info: { w: 10, h: 10 } } });
const sync = (events: unknown[], ephemeral: unknown[] = []) => ({ next_batch: 's', rooms: { join: { '!r:t': { timeline: { events }, ephemeral: { events: ephemeral } } } } }) as SyncRes;
const receipt = (who: string, id: string, ts: number) => ({ type: 'm.receipt', content: { [id]: { 'm.read': { [who]: { ts } } } } });

test('안 읽은 수: 초대만 받은 사람과 글 뒤에 들어온 사람은 세지 않고, 글을 쓰거나 읽으면 줄어든다', () => {
  const rooms: Rooms = new Map();
  applySync(rooms, sync([member(ME, 'join', 1), member(A, 'join', 2), member(B, 'join', 3), member(C, 'invite', 4), img('$p1', 100), img('$p2', 101)]));
  const r = rooms.get('!r:t')!, [p1, p2] = r.msgs;
  assert.equal(unreadBy(r, p1!), 2); // A, B (C는 초대만)
  applySync(rooms, sync([{ type: 'm.room.message', event_id: '$a', sender: A, origin_server_ts: 200, content: { msgtype: 'm.text', body: '네' } }, member(LATE, 'join', 210)]));
  assert.equal(unreadBy(r, p1!), 1); assert.equal(unreadBy(r, p2!), 1); // 글을 쓴 A는 읽은 것, 나중에 들어온 사람은 빼기
  assert.deepEqual(readers(r, p2!).not, [B]);
  applySync(rooms, sync([], [receipt(B, '$a', 300)]));
  assert.equal(unreadBy(r, p1!), 0); assert.equal(unreadBy(r, p2!), 0); // 방을 열기만 해도(마지막 글에 읽음) 묶음 앞 사진까지 모두 읽음
});
