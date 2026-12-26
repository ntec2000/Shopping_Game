import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT, minePlan, pool, readPlan, shown, WIDGETS } from '../src/ui/widget-data.ts';

test('위젯 배치: 회원, 관리자, 처음 배치 순서로 고르고 끈 위젯은 뺀다', () => {
  assert.deepEqual(shown('home', null, null), DEFAULT.home);
  assert.deepEqual(shown('home', { home: ['news', 'clock'] }, null), ['news', 'clock']);
  assert.deepEqual(shown('home', { home: ['news'], off: ['clock'] }, { home: ['clock', 'dday'] }), ['dday']);
  assert.deepEqual(shown('me', { home: ['news'] }, { me: [] }), [], '회원이 모두 빼면 빈 채로');
  assert.ok(!pool({ off: ['ad'] }).includes('ad'));
});
test('위젯 배치: 모르는 이름과 틀린 모양은 버린다', () => {
  assert.equal(readPlan(null), null); assert.equal(readPlan({}), null); assert.equal(readPlan([]), null);
  assert.deepEqual(readPlan({ home: ['clock', 'clock', 'toString', 3], me: 'x' }), { home: ['clock'] });
  for (const l of Object.values(DEFAULT)) for (const k of l) assert.ok(WIDGETS[k]);
});
test('위젯 배치: 계정에 적힌 것이 이 기기 것보다 먼저, 계정이 비어 있으면 이 기기 것', () => {
  const local = JSON.stringify({ home: ['clock'] });
  assert.deepEqual(minePlan(undefined, local), { home: ['clock'] });
  assert.deepEqual(minePlan({ home: ['news', 'lotto'] }, local), { home: ['news', 'lotto'] });
  assert.equal(minePlan({}, local), null, '처음 배치로 되돌린 계정');
  assert.deepEqual(minePlan({ home: ['news'] }, local, true), { home: ['clock'] }, '못 올린 것이 먼저');
  assert.equal(minePlan({ home: ['news'] }, '', true), null, '처음 배치로를 못 올린 때');
  assert.equal(minePlan(undefined, '{깨짐'), null);
});
