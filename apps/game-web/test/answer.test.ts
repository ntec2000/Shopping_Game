import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bits, clean, isRisky, parseAnswer, plain } from '../src/talk/kit/answer.ts';

const one = (s: string) => parseAnswer(s).blocks;
test('표: 칸이 모자라거나 남아도 글을 잃지 않는다', () => {
  assert.deepEqual(one('비교예요.\n| 이름 | 값 |\n|---|:-:|\n| 가 | ✓ |\n| 나 |\n| 다 | 1 | 2 |\n끝'), [
    { t: 'p', text: '비교예요.' }, { t: 'table', head: ['이름', '값'], rows: [['가', '✓'], ['나', ''], ['다', '1 | 2']] }, { t: 'p', text: '끝' }]);
  assert.equal(one('a | b 는 또는이에요')[0]!.t, 'p');
});
test('순서: 아래 딸린 줄, 빈 줄, 이어지는 번호', () => {
  assert.deepEqual(one('1. **신청**\n   - 신분증\n\n2. 확인\n\n설명\n\n3. 끝'), [
    { t: 'ol', start: 1, items: [{ text: '**신청**', sub: ['신분증'] }, { text: '확인', sub: [] }] }, { t: 'p', text: '설명' }, { t: 'ol', start: 3, items: [{ text: '끝', sub: [] }] }]);
  for (const s of ['12. 25 모임', '2026. 12. 25', '1.5배예요', '-5도예요', '3 * 4 * 5']) assert.deepEqual(one(s), [{ t: 'p', text: s }]);
});
test('체크, 목록, 제목, 결론, 코드', () => {
  assert.deepEqual(one('## 준비\n- [ ] 여권\n- [x] 표\n\n결론: 가요\n---\n* 하나\n```html\n<script>1</script>\n```'), [
    { t: 'h', text: '준비' }, { t: 'check', items: [{ text: '여권', sub: [], on: false }, { text: '표', sub: [], on: true }] }, { t: 'sum', text: '결론: 가요' },
    { t: 'ul', items: [{ text: '하나', sub: [] }] }, { t: 'code', text: '<script>1</script>' }]);
  assert.equal(one('```markdown\n1. 가\n2. 나\n```')[0]!.t, 'ol');
});
test('스크립트, 태그, 링크, 그림 주소를 뺀다', () => {
  const bad = '앞<script>alert(1)</script> <img src=x onerror=alert(1)>뒤 <a href="https://evil.example/a">여기</a> [이름](https://evil.example) ![그림](http://e.example/p.png?q=1) https://e.example/x에서 www.e.example. javascript:alert(1) data:text/html;base64,AAAA <https://e.example/z> [https://e.example](https://e.example)';
  const { blocks, cut } = parseAnswer(bad), out = plain(blocks);
  assert.doesNotMatch(out, /script|onerror|<|evil|example|https?:|www\.|data:|AAAA/i); assert.match(out, /여기.*이름.*그림.*에서/); assert.equal(cut, 9);
  assert.equal(parseAnswer('```\ncurl https://e.example/a\n```').cut, 1);
  assert.equal(clean('a < b 이고 c > d, List<Foo>, <b>굵게</b><br>다음').text, 'a < b 이고 c > d, List<Foo>, 굵게\n다음');
  assert.equal(clean('data: 자료, 시간 10:30, [중요](참고)').text, 'data: 자료, 시간 10:30, [중요](참고)');
});
test('보통 글은 그대로다', () => { const s = '안녕하세요.\n반가워요!\n\n가격은 1,000원 (10% 할인)이에요.'; assert.equal(plain(one(s)), s); });
test('굵게와 복사할 글', () => {
  assert.deepEqual(bits('a **b** `c` *d* 3*4*5'), [{ text: 'a ' }, { text: 'b', as: 'b' }, { text: ' ' }, { text: 'c', as: 'code' }, { text: ' ' }, { text: 'd', as: 'em' }, { text: ' 3*4*5' }]);
  assert.equal(plain(one('|**가**|나|\n|--|--|\n|1|2|')), '가\t나\n1\t2');
});
test('원문 확인이 필요한 이야기', () => {
  for (const s of ['전세 계약서 봐 줘', '연말정산', '감기약 복용', 'Is this contract ok?', 'thuế']) assert.ok(isRisky(s), s);
  for (const s of ['김치찌개 끓이는 법', '주말 여행', 'taxi fare']) assert.ok(!isRisky(s), s);
});
test('긴 이상한 글에도 멈추지 않는다', () => {
  const t = Date.now(); for (const s of ['<script ', '[', '![](', '<a b=', '**', '|-', '- [ ', '`', '<!--', 'https://', '|--', '* ']) parseAnswer(s.repeat(8000 / s.length));
  for (const s of ['*'.repeat(8000), `|${'-'.repeat(4000)}\n|${'-'.repeat(3990)}x`, `https://${'a'.repeat(7000)}(`, `# ${' '.repeat(7900)}x`]) { parseAnswer(s); bits(s); }
  assert.ok(Date.now() - t < 1500, `${Date.now() - t}ms`);
});
test('HTML로 넣는 길이 없다', () => { for (const f of ['talk/answer-ui.ts', 'talk/kit/answer.ts', 'pages/ai.ts']) assert.doesNotMatch(readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), /innerHTML|outerHTML|insertAdjacentHTML|DOMParser|srcdoc|href|createContextualFragment/); });
