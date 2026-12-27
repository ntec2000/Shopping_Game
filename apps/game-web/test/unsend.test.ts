import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mxcIn } from '../src/talk/unsend.ts';

test('글 안의 서버 파일 주소를 모두(10개까지, 같은 것은 한 번) 찾는다', () => {
  assert.deepEqual(mxcIn({ body: '안녕', photos: ['mxc://t/a', 'mxc://t/a', 'https://x'], cover: { url: 'mxc://t/b' } }), ['mxc://t/a', 'mxc://t/b']);
  assert.equal(mxcIn({ p: Array.from({ length: 30 }, (_, i) => `mxc://t/${i}`) }).length, 10);
  assert.deepEqual(mxcIn(null), []);
});
