import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mediaRetry } from '../src/talk/media-retry.ts';

test('사진 로딩 실패 후 재시도하고 동시 요청은 중복하지 않는다', async () => {
  let calls = 0, failures = 0;
  const retry = mediaRetry(async () => { calls++; if (calls === 1) throw new Error('offline'); }, () => { failures++; });
  retry(); retry();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(calls, 1);
  assert.equal(failures, 1);
  retry();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(calls, 2);
  assert.equal(failures, 1);
});
