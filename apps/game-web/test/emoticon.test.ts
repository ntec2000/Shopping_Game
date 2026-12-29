import { test } from 'node:test'; import assert from 'node:assert/strict';
import { liveOf } from '../src/talk/emo-live-data.ts'; import { liveSvg } from '../src/talk/emo-live.ts'; import { GLYPH } from '../src/talk/emo-live-glyph.ts';
import { setPaid, chosen, LIVE, starOf, toggleStar, allEmoji, EACH, EMOTICON, emoContent, emoMotion, emoSvg, emoText, findEmo, readEmo, PRICE, recentOf, SETS, setOf, THEME, usedEmo, WHO } from '../src/talk/emoticon-data.ts';
test('이모티콘: 모든 세트의 그림이 빠짐없이 있고 바깥 파일이나 코드를 부르지 않는다', () => {
  assert.equal(new Set(SETS.map((s) => s.id)).size, SETS.length); assert.ok(SETS.some((s) => !s.price));
  for (const s of SETS) for (let n = 0; n < EACH; n++) { const svg = emoSvg(s, n); assert.ok(emoText(s, n)); assert.match(emoMotion(s, n), /^(hop|sway|shake|pop)$/); assert.doesNotMatch(svg, /undefined|NaN|href|script|url\(/); assert.equal(svg.split('<g').length, svg.split('</g>').length); }
});
test('이모티콘 샵: 캐릭터마다 모든 주제가 있고 움직이는 묶음만 포인트로 받는다 (서버 Emoticons.php와 같은 규칙)', () => {
  assert.equal(SETS.length, Object.keys(WHO).length * Object.keys(THEME).length); assert.ok([...SETS, ...LIVE].every((s) => s.price === 0), '포인트 샵이 열리기 전에는 모두 무료');
  setPaid(['live', 'day', 'hello', 'cheer', 'toString', 3]); for (const s of [...SETS, ...LIVE]) { assert.match(s.id, /^[a-z]{1,16}-[a-z]{1,16}$/); assert.equal(s.price, PRICE[s.live ? 'live' : s.theme] ?? 0); }
  assert.equal(SETS.filter((s) => s.price).length, 0); assert.ok(LIVE.every((s) => s.price === 300)); setPaid(undefined); assert.equal(LIVE[0]!.price, 0);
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
test('움직이는 이모티콘: 모두 글자 윤곽선이 있고 바깥 파일을 부르지 않는다', () => {
  assert.equal(LIVE.length * EACH, 480); assert.equal(new Set(LIVE.flatMap((s) => Array.from({ length: EACH }, (_, n) => `${s.id}${emoText(s, n)}`))).size, 480);
  for (const s of LIVE) { assert.equal(s.price, 0); assert.equal(s.live!.lines.length, EACH); for (let n = 0; n < EACH; n++) { const x = liveOf(s.live!, n), svg = liveSvg(x); assert.equal(readEmo(emoContent(s, n)[EMOTICON])?.set, s);
    for (const ch of x.text.replace(/ /g, '')) assert.ok(GLYPH[ch], `글자 없음 ${ch}`); assert.doesNotMatch(svg, /undefined|NaN|href|script|https?:(?!\/\/www\.w3\.org)/); for (const [, id] of svg.matchAll(/url\(#(\w+)\)/g)) assert.ok(svg.includes(`id="${id}"`), `${x.text} ${id}`); assert.doesNotMatch(liveSvg(x, { still: true }), /<style/); assert.doesNotMatch(liveSvg(x, { secs: 8 }), /infinite/); } }
});
test('내 이모티콘: 고른 순서로만 보이고 없는 묶음은 거른다. 즐겨찾기는 켜고 끈다', () => {
  const [a, b, d] = LIVE; assert.deepEqual(chosen(undefined, [a!, b!]), [a, b]); assert.deepEqual(chosen({ use: [b!.id, 'x', b!.id, a!.id, d!.id] }, [a!, b!]), [b, a]); assert.deepEqual(chosen({ use: [] }, [a!]), []);
  let v: Record<string, unknown> = toggleStar({ recent: [] }, a!, 1); assert.equal(starOf(v).length, 1); v = toggleStar(v, b!, 2); assert.equal(starOf(v)[0]!.set, b); v = toggleStar(v, a!, 1); assert.equal(starOf(v).length, 1); assert.ok('recent' in v);
});
