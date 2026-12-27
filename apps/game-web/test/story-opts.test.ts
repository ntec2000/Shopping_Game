import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanMail, cleanPhone, hitWord, months, readOpts, readSaved, readWords, toggleSaved } from '../src/talk/app/story-opts.ts';

test('내 계정 화면: 연락처는 모양이 맞을 때만, 켠 것만 남는다', () => {
  assert.equal(cleanPhone('02-1234-5678'), '0212345678'); assert.equal(cleanPhone('javascript:1'), ''); assert.equal(cleanMail('a@b.kr'), 'a@b.kr'); assert.equal(cleanMail('a@b'), '');
  assert.deepEqual(readOpts({ hideLikes: 'yes', phone: 'x' }), { hideLikes: false, noRepost: false, phone: '', mail: '' });
});
test('저장한 글: 넣고 빼고, 이상한 값은 버린다', () => {
  const x = { r: '!a:b', e: '$1' }; assert.deepEqual(toggleSaved([], x), [x]); assert.deepEqual(toggleSaved([x], x), []); assert.deepEqual(readSaved({ list: [x, { r: 'bad', e: '$2' }, null] }), [x]);
});
test('숨길 단어와 달마다 묶기(한국 날짜)', () => {
  assert.deepEqual(readWords({ words: [' 광고 ', '광고', '', 3] }), ['광고']); assert.ok(hitWord(['SPAM'], 'this is spam')); assert.ok(!hitWord([], 'x'));
  const m = months([{ ts: Date.UTC(2026, 10, 30, 16), hits: 1, photo: 'a' }, { ts: Date.UTC(2026, 11, 2), hits: 5, photo: 'b' }, { ts: Date.UTC(2026, 10, 1), hits: 9 }]);
  assert.deepEqual(m.map((x) => [x.key, x.posts, x.hits, x.photo]), [['2026-12', 2, 6, 'b'], ['2026-11', 1, 9, undefined]]);
});
