import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onceOk } from '../src/api/once.ts';

test('첫 화면의 동시 요청은 계정 발급 하나를 함께 기다리고, 늦게 온 요청도 새 계정을 만들지 않는다', async () => {
  let n = 0, done = false;
  const guest = onceOk(async () => { n++; await new Promise((r) => setTimeout(r, 5)); return done = true; });
  await Promise.all([guest(), guest().then(() => assert.ok(done))]);
  await guest();
  assert.equal(n, 1);
});
test('발급에 실패하면 다음에 다시 시도한다', async () => {
  let n = 0;
  const guest = onceOk(async () => { if (++n === 1) throw new Error('offline'); return n > 2; });
  await assert.rejects(guest()); await guest(); await guest(); await guest();
  assert.equal(n, 3);
});
