import test from 'node:test';
import assert from 'node:assert/strict';
import { findListings, newListing } from '../src/talk/app/market.ts';

const base = { id: 'x', seller: '@a:x', title: '유아 자전거', body: '찾아요', price: 0, category: 'kids' as const, photos: [] as string[], dong: '역삼동' };
test('구해요는 사진 없이도, 팔아요는 사진이 있어야, 모르는 거래 방법은 만나서로', () => {
  const want = newListing({ ...base, kind: 'want', way: 'teleport' as never }, 1);
  assert.equal(want.kind, 'want'); assert.equal(want.way, 'meet');
  assert.throws(() => newListing({ ...base }, 1), /사진/);
  assert.equal(newListing({ ...base, photos: ['mxc://s/p'], way: 'both' }, 1).way, 'both');
});
test('구해요만 보기, 나눔에는 구해요를 섞지 않음', () => {
  const list = [{ event: '1', at: 1, listing: newListing({ ...base, kind: 'want' }, 1) }, { event: '2', at: 2, listing: newListing({ ...base, photos: ['mxc://s/p'] }, 2) }];
  const q = { text: '', category: '', sort: 'new' as const, open: true, free: false, liked: null };
  assert.deepEqual(findListings(list, { ...q, want: true }).map((x) => x.event), ['1']);
  assert.deepEqual(findListings(list, { ...q, free: true }).map((x) => x.event), ['2']);
});
