import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agreedTo, TERMS_V, welcomed } from '../src/ui/access-gate.ts';
import { checkInfo, DOCS, fullAddress, readInfo, under14 } from '../src/talk/terms.ts';

test('동의: 지금 판에 동의하고 끝까지 본 사람만 지나간다', () => {
  const c = { v: TERMS_V, age14: true, at: 1 };
  assert.deepEqual([undefined, {}, { ...c, v: 'old', done: true }, { ...c, age14: false, done: true }, c, { ...c, done: true }].map((x) => [agreedTo(x), welcomed(x)]), [[false, false], [false, false], [false, false], [false, false], [true, false], [true, true]]);
});
test('연락처와 주소: 틀린 번호는 막고, 이상한 값은 빈칸으로', () => {
  assert.deepEqual(readInfo({ name: 3, phone: null, extra: 'x' }), { name: '', phone: '', zip: '', addr: '', addr2: '' });
  assert.equal(checkInfo({ phone: ' +82 10-0000-0000 ' }).phone, '+82 10-0000-0000'); assert.equal(fullAddress(readInfo({ addr: '가로 1', addr2: '2층' })), '가로 1 2층');
  for (const bad of [{ phone: '전화' }, { phone: '123' }, { phone: '0'.repeat(16) }, { zip: '1234' }, { zip: 'abcde' }]) assert.throws(() => checkInfo(bad));
});
test('만 14세는 생일 당일부터', () => {
  const now = new Date(2026, 11, 20, 9);
  assert.deepEqual(['2012-12-20', '2012-12-21', '1960-01-01'].map((x) => under14(x, now)), [false, true, false]);
});
test('약관에 서버 이름이나 빈 줄이 없다', () => { for (const t of Object.values(DOCS)) { assert.ok(!/matrix|synapse/i.test(t)); assert.ok(t.split('\n').every((x) => x.trim())); } });
