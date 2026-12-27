import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 1859에서 이 줄이 주석 안으로 들어가 로그인 뒤 화면이 바뀌지 않았다
test('화면을 바꿀 때 가입 잠금을 다시 정한다', () => {
  const src = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  assert.match(src, /^\s*gate\.locked = next !== 'open';/m);
});
