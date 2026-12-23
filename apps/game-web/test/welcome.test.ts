import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adCheckDue, agreedTo, opted, TERMS_V, welcomed } from '../src/ui/access-gate.ts';
import { CO, DOCS } from '../src/talk/legal.ts';
import { BIZ_PAGE } from '../src/company.ts';
import { checkInfo, fullAddress, readInfo, under14 } from '../src/talk/terms.ts';

test('동의: 지금 판에 동의하고 끝까지 본 사람만 지나간다', () => {
  const c = { v: TERMS_V, age14: true, at: 1 };
  assert.deepEqual([undefined, {}, { ...c, v: 'old', done: true }, { ...c, age14: false, done: true }, c, { ...c, done: true }].map((x) => [agreedTo(x), welcomed(x)]), [[false, false], [false, false], [false, false], [false, false], [true, false], [true, true]]);
});
test('선택 동의: 지금 판에서 시각이 적힌 것만 켜진 것이다', () => {
  const c = { v: TERMS_V, age14: true, loc: 5, ads: 0 };
  assert.deepEqual([opted(c, 'loc'), opted(c, 'ads'), opted(c, 'night'), opted({ ...c, v: 'old' }, 'loc'), opted(undefined, 'loc')], [true, false, false, false, false]);
});
test('연락처와 주소: 틀린 번호는 막고, 이상한 값은 빈칸으로', () => {
  assert.deepEqual(readInfo({ name: 3, phone: null, extra: 'x' }), { name: '', phone: '', zip: '', addr: '', addr2: '' });
  assert.equal(checkInfo({ phone: ' +82 10-0000-0000 ' }).phone, '+82 10-0000-0000'); assert.equal(fullAddress(readInfo({ addr: '가로 1', addr2: '2층' })), '가로 1 2층');
  for (const bad of [{ phone: '전화' }, { phone: '123' }, { phone: '0'.repeat(16) }, { zip: '1' }, { zip: '-1234' }, { zip: '우편' }]) assert.throws(() => checkInfo(bad));
  for (const ok of ['04524', 'SW1A 1AA', '10001-1234', 'M5V 3L9']) assert.equal(checkInfo({ zip: ok }).zip, ok); // 해외 우편번호
});
test('만 14세는 생일 당일부터', () => {
  const now = new Date(2026, 11, 20, 9);
  assert.deepEqual(['2012-12-20', '2012-12-21', '1960-01-01'].map((x) => under14(x, now)), [false, true, false]);
});
test('약관에 서버 이름, 시험·초안 표시, 빈 줄이 없다', () => { for (const t of Object.values(DOCS)) { assert.ok(!/matrix|synapse|초안|시험|정하는 중|undefined/i.test(t)); assert.ok(t.split('\n').every((x) => x.trim())); } });
test('회사 정보: 사업자등록번호 검사 숫자가 맞고 약관에 들어간다', () => {
  const d = [...CO.bizNo.replace(/\D/g, '')].map(Number), w = [1, 3, 7, 1, 3, 7, 1, 3, 5]; // 국세청 검증 규칙
  assert.equal((10 - (w.reduce((s, x, i) => s + x * d[i]!, 0) + Math.floor(d[8]! * 5 / 10)) % 10) % 10, d[9]);
  assert.ok(BIZ_PAGE.endsWith('=3208803933'));
  for (const v of [CO.name, CO.ceo, CO.address, CO.bizNo, CO.mailOrderNo]) assert.ok(DOCS.terms.includes(v) && DOCS.location.includes(v));
});
test('광고 받기는 동의하거나 확인한 지 2년마다 다시 묻는다', () => {
  const D = 86_400_000, now = 2000 * D, c = { v: TERMS_V, age14: true };
  assert.deepEqual([{ ...c, ads: now - 730 * D }, { ...c, ads: now - 729 * D }, { ...c, ads: now - 900 * D, adsAsked: now - D }, { ...c, ads: now - 1500 * D, adsAsked: now - 730 * D }, { ...c, ads: 0 }, undefined].map((x) => adCheckDue(x, now)), [true, false, false, true, false, false]);
});
