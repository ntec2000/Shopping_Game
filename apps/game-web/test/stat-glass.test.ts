// 통계 화면의 유리 카드(stats/glass.css)와 숫자 올라가기(stats/rise.ts): 글자가 읽히고, 스스로 움직이지 않고, 진짜 값으로 끝나는지
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { at } from '../src/stats/rise.ts';

const read = (f: string) => readFileSync(fileURLToPath(new URL(`../src/${f}`, import.meta.url)), 'utf8');
const css = read('stats/glass.css').replace(/\/\*[\s\S]*?\*\//g, '');

test('숫자는 되돌아가지 않고 올라가서 진짜 값으로 끝난다', () => {
  for (const n of [10, 2225, 440_000, 987_654_321]) {
    const seen = Array.from({ length: 41 }, (_, i) => at(n, i / 40));
    assert.equal(seen[0], 0); assert.equal(seen.at(-1), n); assert.equal(at(n, 1.7), n);
    assert.ok(seen.every((v, i) => Number.isInteger(v) && v <= n && (!i || v >= seen[i - 1]!)));
  }
});

test('유리 카드는 스스로 움직이지 않고, 색은 변수만 쓴다', () => {
  assert.doesNotMatch(css, /animation|@keyframes|infinite/);
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgb\(/i);
  assert.match(css, /prefers-reduced-motion: reduce/); assert.match(css, /prefers-reduced-transparency: reduce/);
  for (const [, body] of css.matchAll(/transition: ([^;]*);/g)) assert.ok(!/\ball\b/.test(body!), body);
});

test('쉬운 화면과 회원이 고른 테마에서는 켜지지 않는다', () => {
  for (const [line] of css.matchAll(/^.*\.st-glass.*$/gm)) assert.match(line, /html\.kd\.bgfx:not\(\.big-ui, \[style\*='--theme-bg'\]\)/);
});

test('가장 진한 연두 위에서도 가장 옅은 글자가 4.5:1을 넘는다', () => {
  const lum = (name: string) => { const x = new RegExp(`--${name}: #([0-9a-f]{6})`).exec(read('design.css'))![1]!; return [0, 2, 4].map((i) => { const v = parseInt(x.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i]!, 0); };
  const ratio = (lum('lime') + .05) / (lum('ink-3') + .05);
  assert.ok(ratio >= 4.5, `대비 ${ratio.toFixed(2)}`); // 카드 밖 글자가 연두 원에 바로 걸쳐도
});
