import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quietNow, readQuiet, readSplit, share, SPLIT_OK, splitPaid } from '../src/talk/own-data.ts';
test('나누어도 합은 같다', () => { const s = share(10000, ['@a', '@b', '@c']); assert.deepEqual(s, { '@a': 3334, '@b': 3333, '@c': 3333 }); assert.ok(readSplit({ total: 10000, who: s })); assert.equal(readSplit({ total: 10001, who: s }), null); assert.equal(readSplit({ total: 1, who: { '@a': 2, '@b': -1 } }), null); });
test('보냈다는 표시는 본인과 받을 사람만', () => {
  const s = readSplit({ total: 300, who: share(300, ['@a', '@b', '@c']) })!, m = (sender: string, user: string, on = true, id = '$1') => ({ sender, content: { [SPLIT_OK]: { id, user, on } } });
  assert.deepEqual([...splitPaid('$1', '@a', s, [m('@b', '@b'), m('@b', '@c'), m('@c', '@c', true, '$2')])], ['@a', '@b']);
  assert.deepEqual([...splitPaid('$1', '@a', s, [m('@a', '@c'), m('@c', '@c', false)])], ['@a']);
});
test('방해 금지는 밤을 넘긴다', () => { const q = readQuiet({ on: true }), at = (h: number, m = 0) => new Date(2026, 11, 21, h, m); assert.equal(quietNow(q, at(23)), true); assert.equal(quietNow(q, at(7, 59)), true); assert.equal(quietNow(q, at(8)), false); assert.equal(quietNow({ ...q, on: false }, at(23)), false); assert.equal(quietNow({ on: true, from: 780, to: 840 }, at(13, 30)), true); assert.equal(readQuiet({ from: 9999 }).from, 1320); });
test('앱 색 테마: 바탕에 맞춰 글자색을 고르고, 흰 바탕에 안 보이는 강조색은 글자로 쓰지 않는다', async () => {
  const { inkOn, readableOnWhite, THEMES, lum } = await import('../src/talk/own-data.ts');
  assert.equal(inkOn('#d8f34e'), '#101010'); assert.equal(inkOn('#1b1b1e'), '#ffffff'); assert.equal(readableOnWhite('#d8f34e'), false); assert.equal(readableOnWhite('#1b1b1e'), true);
  for (const [, b, a] of Object.values(THEMES)) { assert.ok(lum(b) >= 0.6, b); assert.match(inkOn(a), /^#(101010|ffffff)$/); }
});
test('내 이메일: 주소에 맞는 메일함을 고르고 모르는 회사는 고르지 않는다', async () => {
  const { mailOf } = await import('../src/talk/mail.ts');
  assert.deepEqual(['a@gmail.com', 'b@NAVER.com', 'c@hanmail.net', 'd@hotmail.co.kr', 'e@company.kr', 'bad'].map((x) => mailOf(x)?.[0] ?? null), ['지메일', '네이버 메일', '다음 메일', '아웃룩', null, null]);
});
