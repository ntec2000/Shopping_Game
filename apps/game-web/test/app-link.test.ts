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
  assert.deepEqual(appLink('https://talk.test/app/#/club/!a/%2561tt.1', here), { hash: '', ask: '' }, '두 번 바꿔 적은 출석 주소는 열지 않음');
  assert.deepEqual(appLink('https://talk.test/app/#/mall?q=a%26b', here), { hash: '#/mall?q=a%26b', ask: '' }, '검색어 속 %26은 원래대로 연다');
  assert.deepEqual(appLink('https://talk.test/app/#/mall?%72=ABCD1234&q=1', here), { hash: '#/mall?q=1', ask: '' }, '글자를 바꿔 적은 추천 코드도 뗀다');
  assert.equal(appLink('https://evil.test/app/#/mall', here), null);
  assert.equal(appLink('https://talk.test/other/#/mall', here), null);
});

test('가입 때 적은 추천 코드는 그 계정에서만 쓴다', async () => {
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  const { markJoinRef, joinRef } = await import('../src/ui/access-gate.ts');
  markJoinRef('ABCD1234', '@a:t');
  assert.equal(joinRef('@a:t'), 'ABCD1234');
  assert.equal(joinRef('@b:t'), '', '같은 휴대폰의 다른 계정에는 붙지 않음');
  assert.equal(joinRef(''), '');
  markJoinRef('ABCD1234'); assert.equal(joinRef('@a:t'), '', '계정 없이는 적지 않음');
});
