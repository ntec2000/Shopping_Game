import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isPublicRead, shareLink } from '../src/api/talk-shop.ts';

const alice = { userId: '@alice:example.org', token: 'a' }, bob = { userId: '@bob:example.org', token: 'b' };
test('동시에 401을 받은 요청은 톡 계정을 한 번만 연결하고, 다른 계정은 따로 연결한다', async () => {
  const calls: string[] = [], link = shareLink(async (s) => { calls.push(s.userId); await null; });
  await Promise.all([link(alice), link(alice), link(bob)]);
  assert.deepEqual(calls, [alice.userId, bob.userId]);
  await link(alice);
  assert.equal(calls.length, 3); // 쿠키가 다시 만료되면 다시 연결
});
test('연결 실패는 기억하지 않는다', async () => {
  let n = 0; const link = shareLink(async () => { if (++n === 1) throw new Error('offline'); });
  await assert.rejects(link(alice)); await link(alice);
});
test('로그인 없이 되는 것은 공개 정보 읽기뿐', () => {
  for (const p of ['/v1/features', '/v1/events?area=1', '/v1/ads/points-info', '/v1/ctx/catalog']) assert.ok(isPublicRead('GET', p), p);
  for (const p of ['/v1/rewards/summary', '/v1/stores/3/extras', '/v1/featuresx']) assert.ok(!isPublicRead('GET', p), p);
  assert.ok(!isPublicRead('POST', '/v1/ads'));
});
