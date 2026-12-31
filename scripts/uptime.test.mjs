import test from 'node:test';
import assert from 'node:assert/strict';
import { down, LOOK, tell } from './uptime.mjs';

const good = (u) => LOOK.find(([, p]) => u.endsWith(p))[2][0], none = async () => {};
const hub = (open = []) => { const did = []; return { did, api: async (m, p, b) => { did.push([m, p, b]); return m === 'GET' ? open : {}; } }; };
const mine = { number: 7, title: '서버가 답하지 않아요', user: { login: 'github-actions[bot]' } };

test('모두 답하면 한 번만 묻고 끝낸다', async () => { let n = 0; assert.deepEqual(await down(async (u) => { n++; return good(u); }, none), []); assert.equal(n, LOOK.length); });
test('잠깐 끊긴 것은 알리지 않는다', async () => { let n = 0; assert.deepEqual(await down(async (u) => { if (n++ < 6) throw new Error('끊김'); return good(u); }, none), []); });
test('쇼핑이 500을 주면 쇼핑만', async () => assert.deepEqual(await down(async (u) => (u.includes('/api/') ? 500 : good(u)), none), ['쇼핑']));
test('모두 멈추면 이슈 하나, 이미 열려 있으면 그대로', async () => {
  const a = hub(); await tell(['톡', '쇼핑'], a.api, 'me'); assert.equal(a.did.length, 2); assert.deepEqual(a.did[1][2].assignees, ['me']); assert.match(a.did[1][2].body, /톡, 쇼핑/);
  const b = hub([mine]); await tell(['톡'], b.api, 'me'); assert.equal(b.did.length, 1);
});
test('다시 되면 내가 연 이슈만 닫는다', async () => {
  const a = hub([mine, { ...mine, number: 8, user: { login: 'other' } }]); await tell([], a.api, 'me');
  assert.deepEqual(a.did.slice(1).map(([m, p]) => m + p), ['POST/issues/7/comments', 'PATCH/issues/7']);
});
test('멈춘 것이 없고 이슈도 없으면 아무것도 하지 않는다', async () => { const a = hub(); await tell([], a.api, 'me'); assert.equal(a.did.length, 1); });
