import test from 'node:test'; import assert from 'node:assert/strict';
import { faceFor, readMulti } from '../src/talk/multi-data.ts';
import { readLook } from '../src/talk/look-data.ts';
import { block } from '../src/talk/kit/contacts.ts';
test('멀티프로필: 한 친구는 한 프로필만, 잘못된 사진은 버린다', () => {
  const l = readMulti({ list: [{ id: '1', name: ' 회사 ', avatar: 'mxc://a.b/c', to: ['@x:a', '@y:a'] }, { id: '2', name: '동창', avatar: 'https://evil', to: ['@x:a', '@z:a', 3] }, { id: '3', name: '' }, null] });
  assert.deepEqual(l, [{ id: '1', name: '회사', avatar: 'mxc://a.b/c', to: ['@x:a', '@y:a'] }, { id: '2', name: '동창', to: ['@z:a'] }]);
  assert.deepEqual(faceFor(l, '@z:a', { name: '나', avatar: 'mxc://a.b/me' }), { name: '동창', avatar: undefined }); assert.equal(faceFor(l, '@q:a', { name: '나' }).name, '나'); assert.deepEqual(readMulti(undefined), []);
});
test('움직이는 프로필: 우리 서버 파일 주소만 받는다', () => {
  assert.deepEqual(readLook({ move: { of: 'mxc://a.b/p', url: 'mxc://a.b/v' } }).move, { of: 'mxc://a.b/p', url: 'mxc://a.b/v' });
  for (const url of ['javascript:alert(1)', 'https://a.b/v', 'mxc://a.b/../v', 1]) assert.equal(readLook({ move: { of: 'mxc://a.b/p', url } }).move, undefined);
});
test('차단 목록은 있던 사람을 지우지 않는다', () => { assert.deepEqual(Object.keys(block({ ignored_users: { '@a:b': {} } }, '@c:d', true).ignored_users), ['@a:b', '@c:d']); });
