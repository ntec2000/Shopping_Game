import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MatrixShopSession } from '../src/api/matrix-session.ts';

const alice = { userId: '@alice:example.org', token: 'test-a' };
const bob = { userId: '@bob:example.org', token: 'test-b' };
test('동시 쇼핑 요청은 한 번만 톡 계정을 연결한다', async () => {
  let calls = 0;
  const s = new MatrixShopSession(async () => { calls++; });
  await Promise.all([s.ensure(alice), s.ensure(alice), s.ensure(alice)]);
  assert.equal(calls, 1);
});
test('계정 변경 시 새 계정을 연결한다', async () => {
  const calls: string[] = [];
  const s = new MatrixShopSession(async (who) => { calls.push(who.userId); });
  await s.ensure(alice); await s.ensure(bob);
  assert.deepEqual(calls, [alice.userId, bob.userId]);
});
test('연결 실패를 성공으로 캐시하지 않는다', async () => {
  let calls = 0;
  const s = new MatrixShopSession(async () => { if (++calls === 1) throw new Error('offline'); });
  await assert.rejects(s.ensure(alice)); await s.ensure(alice);
  assert.equal(calls, 2);
});
test('만료 응답 후 다시 연결한다', async () => {
  let calls = 0;
  const s = new MatrixShopSession(async () => { calls++; });
  await s.ensure(alice); s.reset(); await s.ensure(alice);
  assert.equal(calls, 2);
});
test('진행 중 계정 변경은 첫 연결이 끝난 후 처리한다', async () => {
  const calls: string[] = [];
  let release!: () => void;
  const wait = new Promise<void>((resolve) => { release = resolve; });
  const s = new MatrixShopSession(async (who) => { calls.push(who.userId); if (who === alice) await wait; });
  const a = s.ensure(alice), b = s.ensure(bob); release(); await Promise.all([a, b]);
  assert.deepEqual(calls, [alice.userId, bob.userId]);
});
