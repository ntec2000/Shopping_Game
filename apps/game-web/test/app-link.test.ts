import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appLink } from '../src/talk/guard/link.ts';

const here = 'https://talk.test/app/#/talk/r/x';
test('대화 속 앱 링크: 추천 코드 떼기, 글자 바꾼 출석도 묻기, 남의 주소는 앱 링크 아님', () => {
  assert.deepEqual(appLink('https://talk.test/app/#/mall/i/p1?r=ABCD1234', here), { hash: '#/mall/i/p1', ask: '' });
  assert.deepEqual(appLink('https://talk.test/app/#/mall&amp;r=ABCD1234&x=1', here), { hash: '#/mall?x=1', ask: '' });
  assert.deepEqual(appLink('https://talk.test/app/#/shops?kkb_ref=ABCD1234', here), { hash: '#/shops', ask: '' });
  assert.equal(appLink('https://talk.test/app/#/club/!a/%61tt.1', here)?.ask, '출석할까요?');
  assert.equal(appLink('https://talk.test/app/#/flea', here)?.ask, '광장에 들어갈까요?');
  assert.deepEqual(appLink('https://talk.test/app/#/x%E0%A4%A', here), { hash: '', ask: '' });
  assert.equal(appLink('https://evil.test/app/#/mall', here), null);
  assert.equal(appLink('https://talk.test/other/#/mall', here), null);
});
