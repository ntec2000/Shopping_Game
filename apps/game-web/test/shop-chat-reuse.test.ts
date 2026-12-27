import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MatrixClient, SHOPCHAT } from '../src/talk/matrix.ts';

// 문의 방은 '내가 만들었고 남은 사람이 나와 사장님 둘뿐'일 때만 다시 쓴다. 사기꾼이 사장님을 불러 만든 방, 셋째 사람이 있는 방은 새로 만든다
const room = (id: string, maker: string, people: string[], shop = 's1') => ({ id, members: Object.fromEntries(people.map((u) => [u, { membership: 'join' }])),
  state: new Map<string, { sender?: string; content: Record<string, unknown> }>([['m.room.create|', { sender: maker, content: { 'com.kkakkabatalk.kind': 'shopchat' } }], [`${SHOPCHAT}|`, { content: { shop } }]]) });
const open = async (rooms: ReturnType<typeof room>[]) => {
  let made = '';
  const fake = { session: { userId: '@me:t' }, rooms: new Map(rooms.map((r) => [r.id, r])), call: async () => { made = 'new'; return { room_id: '!new' }; }, setState: async () => ({}) };
  const id = await (MatrixClient.prototype.openShopChat as (this: unknown, s: object) => Promise<string>).call(fake, { id: 's1', name: '가게', face: '', owner: '@boss:t' });
  return made || id;
};

test('매장 톡 방 다시 쓰기', async () => {
  assert.equal(await open([room('!mine', '@me:t', ['@me:t', '@boss:t'])]), '!mine');
  assert.equal(await open([room('!fraud', '@fraud:t', ['@me:t', '@boss:t'])]), 'new', '남이 만든 방');
  assert.equal(await open([room('!three', '@me:t', ['@me:t', '@boss:t', '@x:t'])]), 'new', '셋째 사람이 있는 방');
  assert.equal(await open([room('!other', '@me:t', ['@me:t', '@boss:t'], 's2')]), 'new', '다른 가게');
});
