import { test } from 'node:test'; import assert from 'node:assert/strict';
import { EACH, EMOTICON, emoContent, emoMotion, emoSvg, emoText, readEmo, recentOf, SETS, setOf, usedEmo } from '../src/talk/emoticon-data.ts';
test('이모티콘: 모든 세트의 그림이 빠짐없이 있고 바깥 파일이나 코드를 부르지 않는다', () => {
  assert.equal(new Set(SETS.map((s) => s.id)).size, SETS.length); assert.ok(SETS.some((s) => !s.price));
  for (const s of SETS) for (let n = 0; n < EACH; n++) { const svg = emoSvg(s, n); assert.ok(emoText(s, n)); assert.match(emoMotion(s, n), /^(hop|sway|shake|pop)$/); assert.doesNotMatch(svg, /undefined|NaN|href|script|url\(/); assert.equal(svg.split('<g').length, svg.split('</g>').length); }
});
test('이모티콘 글: 있는 세트와 번호만 읽는다', () => {
  const s = setOf('kabi-day')!; assert.equal(readEmo(emoContent(s, 3)[EMOTICON])?.n, 3);
  for (const bad of [null, 'x', {}, { set: 'kabi-day', n: EACH }, { set: 'kabi-day', n: 1.5 }, { set: 'kabi-day', n: '1' }, { set: '../x', n: 0 }]) assert.equal(readEmo(bad), null);
});
test('최근 이모티콘: 앞으로 오고 겹치지 않고 24개까지', () => {
  let v: Record<string, unknown> | undefined; for (const s of SETS.slice(0, 3)) for (let n = 0; n < EACH; n++) v = usedEmo(v, s, n);
  assert.equal(recentOf(v).length, 24); v = usedEmo(v, SETS[2]!, 5); assert.equal(recentOf(v).length, 24); assert.equal(recentOf(v)[0]!.n, 5); assert.deepEqual(recentOf({ recent: 'x' }), []);
});
