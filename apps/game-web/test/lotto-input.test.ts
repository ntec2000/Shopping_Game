import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHistoryLine, lineSummary, formatLine, searchRounds } from '../src/lotto/analyze.ts';
import type { DrawRow } from '../src/lotto/stats.ts';

test('역대 확인 번호는 공백이나 쉼표로 구분된 유효한 서로 다른 6개만 허용한다', () => {
  assert.deepEqual(parseHistoryLine('45, 12 3, 4 5 6'), [3, 4, 5, 6, 12, 45]);
  for (const text of ['1 2 3 4 5 6 99', '1 1 2 3 4 5', '1 2 3 4 5 -6', '1 2 3 4 5 46', '1 2 3', '']) assert.equal(parseHistoryLine(text), null);
});

test('회차 검색은 최신순으로 접두어를 찾고 잘못된 입력은 결과가 없다', () => {
  const rows: DrawRow[] = [[2, '', 1, 2, 3, 4, 5, 6, 7], [12, '', 1, 2, 3, 4, 5, 6, 7], [1, '', 1, 2, 3, 4, 5, 6, 7]];
  assert.deepEqual(searchRounds(rows, '1').map((r) => r[0]), [12, 1]);
  assert.deepEqual(searchRounds(rows, 'abc'), []);
  assert.deepEqual(searchRounds(rows, '').map((r) => r[0]), [12, 2, 1]);
});

test('복사용 번호는 쉼표로 구분되어 다시 입력할 수 있다', () => {
  const nums = [1, 2, 3, 4, 5, 6];
  assert.equal(formatLine(nums), '1, 2, 3, 4, 5, 6');
  assert.deepEqual(parseHistoryLine(formatLine(nums)), nums);
});

test('생성 조합의 합계와 홀짝 구성을 보여 준다', () => {
  assert.deepEqual(lineSummary([1, 2, 3, 4, 5, 6]), { sum: 21, odd: 3, even: 3, low: 6, high: 0, consecutive: 5 });
  assert.deepEqual(lineSummary([2, 4, 6, 8, 10, 12]), { sum: 42, odd: 0, even: 6, low: 6, high: 0, consecutive: 0 });
});
