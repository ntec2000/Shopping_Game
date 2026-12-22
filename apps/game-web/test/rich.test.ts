import test from 'node:test';
import assert from 'node:assert/strict';
import { readRich, richText, plainRich } from '../src/ui/rich.ts';

test('꾸민 글: 계약 밖의 값은 버리고, https 링크만, 크기 10~48, 색은 #RRGGBB', () => {
  const ps = readRich([{ align: 'center', kind: 'quote', runs: [{ text: '안녕', bold: true, size: 60, color: 'red', link: 'javascript:alert(1)', onclick: 'x' }, { text: '링크', link: 'https://example.com/a', highlight: '#fef08a', size: 22 }] }, { kind: 'script', runs: [{ text: '' }] }, 'x']);
  assert.deepEqual(ps, [{ align: 'center', kind: 'quote', runs: [{ text: '안녕', bold: true }, { text: '링크', size: 22, highlight: '#fef08a', link: 'https://example.com/a' }] }]);
  assert.equal(readRich(Array.from({ length: 150 }, () => ({ runs: [{ text: 'a' }] }))).length, 100);
  assert.equal(richText(plainRich('가\n나')), '가\n나');
});
