import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSaved } from '../src/lotto/saved.ts';

test('저장 번호의 올바른 데이터만 화면에 전달한다', () => {
  const valid = [{ at: '2026-12-19T00:00:00.000Z', nums: [1, 2, 3, 4, 5, 6] }];
  assert.deepEqual(parseSaved(JSON.stringify(valid)), valid);
  assert.deepEqual(parseSaved(null), []);
  for (const raw of ['null', '{}', '"text"', '[null]', '[{"at":"bad","nums":[]}]', '{']) assert.equal(parseSaved(raw), null);
});
