import { test } from 'node:test';
import assert from 'node:assert/strict';
import { airList, airTopic, AIR_LIFE, ONAIR, readAir } from '../src/talk/app/onair.ts';
const now = 1_800_000_000_000, room = (o: object) => ({ room_id: '!a:x', room_type: ONAIR, name: '첫 방송', num_joined_members: 3, topic: airTopic({ kind: 'broadcast', auction: true, by: '민수' }, now), ...o });
test('방송 소식을 적고 읽는다', () => {
  assert.deepEqual(readAir(room({}).topic), { kind: 'broadcast', auction: true, until: now + AIR_LIFE, by: '민수' });
  for (const bad of ['', '{}', 'null', '{"k":"constructor","u":1}', '{"k":"broadcast","u":"1"}', undefined]) assert.equal(readAir(bad), null);
});
test('지금 하고 있는 방송만, 보는 사람이 많은 차례로', () => {
  const list = airList([room({}), room({ room_id: '!b:x', num_joined_members: 6, name: '' }), room({ room_id: '!c:x', room_type: 'other' }), null], now + 1000);
  assert.deepEqual(list.map((x) => [x.id, x.watching, x.title]), [['!b:x', 5, '라이브 방송'], ['!a:x', 2, '첫 방송']]);
  assert.equal(airList([room({})], now + AIR_LIFE + 1).length, 0); assert.equal(airList([room({ topic: airTopic({ kind: 'broadcast', auction: false, by: '' }, now + AIR_LIFE * 5) })], now).length, 0); assert.deepEqual(airList('x', now), []);
});
