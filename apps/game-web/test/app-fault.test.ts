import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAppFault } from '../src/talk/app/app-fault.ts';

test('통신 실패는 앱 오류로 보지 않는다', () => {
  for (const m of ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.', 'Failed to fetch dynamically imported module: x', 'Importing a module script failed.', 'cancelled', 'The network connection was lost.']) assert.equal(isAppFault(new TypeError(m)), false, m);
  for (const n of ['AbortError', 'TimeoutError', 'NetworkError']) assert.equal(isAppFault(new DOMException('', n)), false, n);
  assert.equal(isAppFault(new Error('push')), false);
});
test('화면 코드가 낸 오류는 가려낸다', () => {
  assert.equal(isAppFault(new DOMException('The new child element contains the parent.', 'HierarchyRequestError')), true);
  assert.equal(isAppFault(new TypeError("Cannot read properties of undefined (reading 'x')")), true);
});
