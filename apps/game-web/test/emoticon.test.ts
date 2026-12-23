import { test } from 'node:test'; import assert from 'node:assert/strict';
import { allEmoji, EACH, EMOTICON, emoContent, emoMotion, emoSvg, emoText, findEmo, readEmo, PRICE, recentOf, SETS, setOf, THEME, usedEmo, WHO } from '../src/talk/emoticon-data.ts';
test('이모티콘: 모든 세트의 그림이 빠짐없이 있고 바깥 파일이나 코드를 부르지 않는다', () => {
  assert.equal(new Set(SETS.map((s) => s.id)).size, SETS.length); assert.ok(SETS.some((s) => !s.price));
  for (const s of SETS) for (let n = 0; n < EACH; n++) { const svg = emoSvg(s, n); assert.ok(emoText(s, n)); assert.match(emoMotion(s, n), /^(hop|sway|shake|pop)$/); assert.doesNotMatch(svg, /undefined|NaN|href|script|url\(/); assert.equal(svg.split('<g').length, svg.split('</g>').length); }
});
test('이모티콘 샵: 캐릭터마다 모든 주제가 있고 가격은 주제로 정해진다 (서버 Emoticons.php와 같은 규칙)', () => {
  assert.equal(SETS.length, Object.keys(WHO).length * Object.keys(THEME).length); assert.equal(SETS.filter((s) => !s.price).length, 30);
  for (const s of SETS) { assert.match(s.id, /^[a-z]{1,16}-[a-z]{1,16}$/); assert.equal(s.price, PRICE[s.theme]); }
});
test('이모지 전체: 겹치지 않고 살색 고르기 글자는 넣지 않는다', () => {
  const all = allEmoji().flatMap(([, x]) => x); assert.ok(all.length > 900); assert.equal(new Set(all).size, all.length); assert.ok(all.includes('😀') && all.includes('🍚') && !all.includes('🏻'));
});
test('이모티콘 글: 있는 세트와 번호만 읽는다', () => {
  const s = setOf('kabi-day')!; assert.equal(readEmo(emoContent(s, 3)[EMOTICON])?.n, 3);
  for (const bad of [null, 'x', {}, { set: 'kabi-day', n: EACH }, { set: 'kabi-day', n: 1.5 }, { set: 'kabi-day', n: '1' }, { set: '../x', n: 0 }]) assert.equal(readEmo(bad), null);
});
test('최근 이모티콘: 앞으로 오고 겹치지 않고 24개까지', () => {
  let v: Record<string, unknown> | undefined; for (const s of SETS.slice(0, 3)) for (let n = 0; n < EACH; n++) v = usedEmo(v, s, n);
  assert.equal(recentOf(v).length, 24); v = usedEmo(v, SETS[2]!, 5); assert.equal(recentOf(v).length, 24); assert.equal(recentOf(v)[0]!.n, 5); assert.deepEqual(recentOf({ recent: 'x' }), []);
});
test('이모티콘 찾기: 띄어쓰기와 옮긴 말도 맞추고 가진 묶음에서만 찾는다', () => {
  const s = setOf('kabi-day')!, t = emoText(s, 0), hit = findEmo(` ${[...t].join(' ')} `, [s]); assert.ok(hit.some((x) => x.set === s && x.n === 0));
  assert.ok(hit.length < EACH); const word = s.name.split(' ')[0]!; if (!Array.from({ length: EACH }, (_, n) => emoText(s, n)).some((x) => x.includes(word))) assert.equal(findEmo(s.name, [s]).length, EACH); assert.deepEqual(findEmo('  ', [s]), []); assert.deepEqual(findEmo(t, []), []);
  assert.ok(findEmo('HELLO', [s], (x) => (x === t ? 'Hello!' : x)).some((x) => x.n === 0));
});
test('대화 캡처 줄바꿈: 넓이를 넘기 전에 끊고 줄바꿈을 지킨다', async () => {
  const { wrap } = await import('../src/talk/capture.ts');
  assert.deepEqual(wrap('가나다라마\n바', (s) => s.length <= 2), ['가나', '다라', '마', '바']); assert.equal(wrap('x'.repeat(500), (s) => s.length <= 1).length, 60);
});
