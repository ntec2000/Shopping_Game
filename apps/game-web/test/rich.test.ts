import test from 'node:test';
import assert from 'node:assert/strict';
import { readRich, richText, plainRich } from '../src/ui/rich.ts';

test('꾸민 글: 계약 밖의 값은 버리고, https 링크만, 크기 10~48, 색은 #RRGGBB', () => {
  const ps = readRich([{ align: 'center', kind: 'quote', runs: [{ text: '안녕', bold: true, size: 60, color: 'red', link: 'javascript:alert(1)', onclick: 'x' }, { text: '링크', link: 'https://example.com/a', highlight: '#fef08a', size: 22 }] }, { kind: 'script', runs: [{ text: '' }] }, 'x']);
  assert.deepEqual(ps, [{ align: 'center', kind: 'quote', runs: [{ text: '안녕', bold: true }, { text: '링크', size: 22, highlight: '#fef08a', link: 'https://example.com/a' }] }]);
  assert.equal(readRich(Array.from({ length: 150 }, () => ({ runs: [{ text: 'a' }] }))).length, 100);
  assert.equal(richText(plainRich('가\n나')), '가\n나');
});

test('꾸민 글의 전화번호도 가린다: 한 조각, 여러 조각에 나뉜 번호, 모양은 그대로', async () => {
  const { maskRich } = await import('../src/talk/app/safety.ts');
  const one = maskRich(readRich([{ runs: [{ text: '연락 010-1234-5678 주세요', bold: true }] }]));
  assert.equal(richText(one), '연락 ***-****-**** 주세요'); assert.equal(one[0]!.runs[0]!.bold, true);
  const split = maskRich(readRich([{ runs: [{ text: '번호 010' }, { text: '1234', color: '#e11d48' }, { text: '5678 끝' }] }]));
  assert.equal(richText(split), '번호 *********** 끝'); assert.equal(split[0]!.runs[1]!.color, '#e11d48'); assert.ok(!/\d{4}/.test(richText(split)));
  const mail = maskRich(readRich([{ runs: [{ text: 'a.b@ex' }, { text: 'ample.com' }] }]));
  assert.ok(!richText(mail).includes('ample')); const plain = readRich([{ runs: [{ text: '그냥 글' }] }]); assert.equal(maskRich(plain)[0], plain[0]);
});
test('옛 글의 흰 형광펜은 버린다', () => {
  assert.equal(readRich([{ runs: [{ text: 'a', highlight: '#FFFFFF' }] }])[0]!.runs[0]!.highlight, undefined);
  assert.equal(readRich([{ runs: [{ text: 'a', highlight: '#fef08a' }] }])[0]!.runs[0]!.highlight, '#fef08a');
});
