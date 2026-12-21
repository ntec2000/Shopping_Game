import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32, paged, pptx, xlsx, zip } from '../src/talk/office.ts';
import { fileName, linesOf, partsOf, toSheet, toSlides, toText } from '../src/talk/memo-data.ts';

const text = (b: Uint8Array) => new TextDecoder().decode(b), N = { sum: '핵심', all: '전체', no: '번호', text: '내용' };
test('zip: 정해진 값의 검사 숫자, 파일 수, 목록 자리', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  const z = zip([['a.txt', '가'], ['b.txt', 'bb']]), v = new DataView(z.buffer), end = z.length - 22;
  assert.equal(v.getUint32(end, true), 0x06054b50); assert.equal(v.getUint16(end + 10, true), 2); assert.equal(v.getUint32(v.getUint32(end + 16, true), true), 0x02014b50);
});
test('엑셀과 파워포인트: 특수 글자를 바꿔 적고 수식은 글로 남는다', () => {
  const x = text(xlsx([{ name: 'a/b', wide: [6], rows: [['제목'], ['=1+1 <b>&\u0001']] }])); assert.match(x, /t="inlineStr" s="1"><is><t xml:space="preserve">=1\+1 &lt;b&gt;&amp;<\/t>/); assert.match(x, /sheet name="a b"/);
  assert.match(text(pptx([{ title: '<회의>', lines: ['a'] }])), /&lt;회의&gt;/);
  assert.deepEqual(paged('제목', Array(9).fill('짧은 줄')).map((s) => [s.title, s.lines.length]), [['제목 (1/2)', 7], ['제목 (2/2)', 2]]); assert.deepEqual(paged('제목', []), []);
});
test('정리: AI에 보낼 줄은 한 묶음 80줄, 한 줄 240자 안, 세 줄 이상', () => {
  assert.deepEqual(linesOf('안녕. 반가워요!\n\n끝'), ['안녕.', '반가워요!', '끝']); assert.equal(partsOf('').parts.length, 0); assert.equal(partsOf('한 줄').parts[0]!.length, 3);
  const long = partsOf(Array.from({ length: 5000 }, (_, i) => `${i}번째로 나눈 이야기예요`).join('\n')); assert.ok(long.parts.length <= 4 && long.parts.every((p) => p.length >= 3 && p.length <= 80 && p.every((l) => l.length <= 240)));
  assert.equal(partsOf('가'.repeat(200_000)).cut, true); assert.equal(partsOf('가\n'.repeat(81)).cut, false);
  assert.equal(fileName('a/b:c?'), 'a b c'); assert.equal(fileName(' '), '정리');
  const m = { title: '주간 회의', text: '가\n나', sum: '핵심 줄' }; assert.match(toText(m, '오늘', N), /\[핵심\]\r\n핵심 줄/); assert.ok(toSlides(m, '오늘', N).length > 1000 && toSheet(m, '오늘', N).length > 1000);
});
