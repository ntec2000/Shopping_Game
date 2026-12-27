import test from 'node:test';
import assert from 'node:assert/strict';
import { answered, mutual, pokesIn, pokeWait, POKE_GAP, readOff } from '../src/talk/app/pokes.ts';
import { NUDGE, nudgeContent } from '../src/talk/kit/world.ts';

const said = (id: string, sender: string, to: unknown, ts: number, deleted = false) => ({ id, sender, ts, deleted, content: { [NUDGE]: typeof to === 'string' ? { to } : to } });
test('받은 콕만 고르고 공지 다시 알림(글자 값)과 지운 것은 뺀다', () => {
  assert.deepEqual(pokesIn([said('1', '@a', '@b', 1), said('2', '@a', null, 2), said('3', '@a', '@b', 3, true), said('4', '@a', '@a', 4), { id: '5', sender: '@a', ts: 5, content: { [NUDGE]: '$post' } }]).map((p) => p.id), ['1']);
});
test('서로 찌르면 맞반응, 셋째 사람은 상관없다', () => {
  const l = pokesIn([said('1', '@a', '@b', 10), said('2', '@c', '@a', 20), said('3', '@b', '@a', 30)]);
  assert.equal(answered(l, l[0]!), true); assert.equal(mutual(l, l[2]!), true); assert.equal(answered(l, l[1]!), false); assert.equal(mutual(l, l[0]!), false);
});
test('답이 없으면 한 시간에 한 번, 답이 오면 바로', () => {
  const one = pokesIn([said('1', '@a', '@b', 1000)]); assert.equal(pokeWait(one, '@a', '@b', 1000 + POKE_GAP - 5), 5); assert.equal(pokeWait(one, '@a', '@b', 1000 + POKE_GAP), 0); assert.equal(pokeWait(one, '@a', '@c', 1001), 0); assert.equal(pokeWait(one, '@b', '@a', 1001), 0);
  assert.equal(pokeWait([...one, ...pokesIn([said('2', '@b', '@a', 2000)])], '@a', '@b', 2001), 0);
});
test('알림이 가게 보내고, 받지 않기 값은 걸러 읽는다', () => {
  const c = nudgeContent('@a', '@b', '민수', '지유'); assert.equal(c.msgtype, 'm.text'); assert.deepEqual(c['m.mentions'], { user_ids: ['@b'] });
  assert.deepEqual(readOff({ all: 'yes', off: ['@a', 3] }), { all: false, off: ['@a'] }); assert.deepEqual(readOff(null), { all: false, off: [] });
});
