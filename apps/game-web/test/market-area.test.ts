import { test } from 'node:test';
import assert from 'node:assert/strict';
import { savedArea, matchStore } from '../src/market/area.ts';

test('목록에 없는 저장 지역은 전체 지역으로 표시하고 필터한다', () => {
  assert.equal(savedArea('서울', ['서울', '경기']), '서울');
  assert.equal(savedArea('이전 지역', ['서울', '경기']), '');
  assert.equal(savedArea(null, ['서울', '경기']), '');
});

test('지역 약칭으로 전체 행정구역명이 적힌 매장도 찾는다', () => {
  assert.equal(matchStore({ name: '매장', address: '충청북도 청주시' }, '충북', ''), true);
  assert.equal(matchStore({ name: '매장', address: '전북특별자치도 전주시' }, '전북', ''), true);
  assert.equal(matchStore({ name: '매장', address: '충청남도 천안시' }, '충북', ''), false);
});

test('지역과 매장명·업종·주소 검색을 함께 적용한다', () => {
  const store = { name: '까까 매장', type: '카페', address: '서울 서초구' };
  assert.equal(matchStore(store, '서울', ' 카페 '), true);
  assert.equal(matchStore(store, '경기', '카페'), false);
  assert.equal(matchStore(store, '', '서초'), true);
  assert.equal(matchStore(store, '', '없는매장'), false);
});
