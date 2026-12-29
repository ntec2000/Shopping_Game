import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canMeet, readyRoom } from '../src/talk/meet-data.ts';
import type { MatrixClient } from '../src/talk/matrix.ts';

// 새 가게의 첫 주문: 방은 나 → 권한 → 사장님 차례로 온다. 다 오기 전에 주문하면 '1:1 대화에서만' 오류가 났다
const ME = '@me:t', BOSS = '@boss:t', levels = { content: { users: { [ME]: 100 }, users_default: 0, state_default: 0, events: {} } };
const setup = () => { const room = { id: '!n', members: {} as Record<string, { membership: string }>, state: new Map<string, unknown>() }; return { room, c: { session: { userId: ME }, rooms: new Map([['!n', room]]) } as unknown as MatrixClient }; };

test('사장님까지 온 뒤에 방을 준다', async () => {
  const { room, c } = setup();
  setTimeout(() => { room.members[ME] = { membership: 'join' }; }, 10);
  setTimeout(() => { room.state.set('m.room.power_levels|', levels); }, 30);
  setTimeout(() => { room.members[BOSS] = { membership: 'invite' }; }, 60);
  const r = await readyRoom(c, '!n', 50, 10);
  assert.ok(r && canMeet(c, r));
});
test('끝내 상대가 오지 않으면 들어간 방만, 나도 못 들어갔으면 없음', async () => {
  const { room, c } = setup();
  assert.equal(await readyRoom(c, '!n', 2, 1), null);
  room.members[ME] = { membership: 'join' };
  assert.equal((await readyRoom(c, '!n', 2, 1))?.id, '!n');
});
