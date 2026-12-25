import { test } from 'node:test';
import assert from 'node:assert/strict';
import { twoLines } from '../src/ui/blank.ts';

test('빈 화면 안내: 앞 문장은 제목, 나머지는 설명', () => {
  assert.deepEqual(twoLines('검색 결과가 없어요. 다른 이름으로 찾아보세요.'), ['검색 결과가 없어요.', '다른 이름으로 찾아보세요.']);
  assert.deepEqual(twoLines('찾는 글이 없어요.'), ['찾는 글이 없어요.', '']);
  assert.deepEqual(twoLines('장바구니가 비어 있어요'), ['장바구니가 비어 있어요', '']);
  assert.deepEqual(twoLines('結果がありません。別の名前で検索してください。'), ['結果がありません。', '別の名前で検索してください。']);
  assert.deepEqual(twoLines('버전 1.5를 찾지 못했어요.'), ['버전 1.5를 찾지 못했어요.', '']);
});
