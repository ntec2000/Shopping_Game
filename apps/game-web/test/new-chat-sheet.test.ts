import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

test('고르는 목록의 높이 제한이 새 대화 창 전체에 걸리지 않는다', () => {
  assert.match(read('design.css'), /ul\.talk-pick \{[^}]*max-height/);
  assert.doesNotMatch(read('design.css'), /(^|[}\n,]\s*)\.talk-pick\s*\{[^}]*max-height/);
});
test('새 대화 창의 마지막 단추(아래에 붙어 다님)는 단톡방 찾기가 아니라 대화 시작이다', () => {
  const s = read('talk/new-chat.ts');
  assert.match(s, /findRooms, go\]/); assert.match(s, /findRooms, go\]\)/);
  assert.doesNotMatch(s, /go, findRooms/);
});
