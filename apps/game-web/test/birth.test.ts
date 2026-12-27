import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { flowerPic, gemPic, GIFTS, MONTHS, signsOf, SOURCES } from '../src/fortune/birth.ts';

const file = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
test('열두 달 모두 탄생석·탄생화·꽃말과 그림이 있고 이름이 겹치지 않는다', () => {
  assert.equal(MONTHS.length, 12);
  const stones = MONTHS.flatMap((x) => [x.stone, ...x.stones]), flowers = MONTHS.flatMap((x) => [x.flower, ...x.flowers.map((f) => f[0]!)]);
  assert.equal(new Set(stones).size, stones.length); assert.equal(new Set(flowers).size, flowers.length);
  MONTHS.forEach((x, i) => {
    for (const s of [x.stone, x.about, x.flower, x.means, ...x.flowers.flat()]) assert.ok(s.trim());
    for (const f of x.flowers) assert.equal(f.length, 2);
    for (const p of [gemPic(i + 1), flowerPic(i + 1)]) { const svg = file(`../public/${p}`); assert.match(svg, /^<svg [^>]*viewBox="0 0 96 96">/); assert.doesNotMatch(svg, /NaN|undefined|<image|<script|href=/); }
  });
  for (const s of SOURCES) assert.match(s.url, /^https:\/\//);
});
test('그 달의 별자리: 1월은 염소·물병, 12월은 사수·염소', () => {
  assert.deepEqual(signsOf(1), ['염소자리', '물병자리']); assert.deepEqual(signsOf(12), ['사수자리', '염소자리']);
  for (let m = 1; m <= 12; m++) assert.notEqual(signsOf(m)[0], signsOf(m)[1]);
});
test('건강·돈·법률·결혼 판단처럼 읽히는 말이 없고, 달을 저장하거나 보내지 않는다', () => {
  assert.doesNotMatch(JSON.stringify([MONTHS, GIFTS]), /치료|치유|효능|질병|건강|투자|재물|금전|당첨|소송|결혼|궁합|임신|장수/);
  assert.doesNotMatch(file('../src/pages/birth.ts') + file('../src/fortune/birth.ts'), /localStorage|sessionStorage|fetch\(|api\./);
});
test('선물할 때 살필 꽃: 이름이 겹치지 않고 다섯 말로 모두 옮겨져 있다', () => {
  assert.equal(new Set(GIFTS.map((g) => g[0])).size, GIFTS.length);
  for (const l of ['en', 'ja', 'zh', 'vi', 'fil']) { const t = file(`../src/talk/i18n/shop-${l}.ts`); for (const s of GIFTS.flat()) assert.ok(t.includes(`"${s}": `), `${l}: ${s}`); }
});
