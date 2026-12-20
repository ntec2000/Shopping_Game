import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONSENT, stageOf, TERMS_V } from '../src/ui/access-gate.ts';

const c = (ready: boolean, consent?: Record<string, unknown>) => ({ ready, account: new Map(consent ? [[CONSENT, consent]] : []) });
test('메뉴는 로그인하고 가입을 끝까지 마친 뒤에만 열린다', () => {
  const agreed = { v: TERMS_V, age14: true };
  assert.equal(stageOf(null, false), 'login');
  assert.equal(stageOf(null, true), 'login');
  assert.equal(stageOf(c(false), false), 'wait'); // 계정 기록을 받기 전에는 메뉴를 먼저 보이지 않는다
  assert.equal(stageOf(c(true), false), 'welcome');
  assert.equal(stageOf(c(true, agreed), false), 'welcome'); // 약관만 동의했다
  assert.equal(stageOf(c(true, { ...agreed, done: true }), false), 'open');
});
test('가입을 마친 기기는 연결 전에도 열리고, 약관이 바뀌면 다시 안내한다', () => {
  assert.equal(stageOf(c(false), true), 'open');
  assert.equal(stageOf(c(true, { v: 'old', age14: true, done: true }), true), 'welcome');
});
