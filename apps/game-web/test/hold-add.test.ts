import { test } from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
const { holdAdd, takeAdd } = await import('../src/ui/access-gate.ts');

test('친구 링크로 와서 가입하면 그 친구 아이디를 한 번만 꺼낸다', () => {
  holdAdd('#/friends?add=%40minsu%3Akkakkabatalk.test');
  assert.equal(takeAdd(), '@minsu:kkakkabatalk.test');
  assert.equal(takeAdd(), '', '두 번째는 없음');
  holdAdd('#/friends?add=nobody'); assert.equal(takeAdd(), '', '아이디 모양이 아니면 버림');
  holdAdd('#/talk'); assert.equal(takeAdd(), '');
});
