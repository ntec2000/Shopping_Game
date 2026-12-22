import { test } from 'node:test';
import assert from 'node:assert/strict';
import { brighten, inkOn, lum, THEME_GROUPS, THEMES } from '../src/talk/own-data.ts';
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };
test('테마 30개가 다섯 묶음에 빠짐없이 들어 있다', () => {
  const keys = THEME_GROUPS.flatMap(([, k]) => k);
  assert.equal(keys.length, 30); assert.equal(new Set(keys).size, 30);
  for (const k of keys) assert.ok(THEMES[k], k);
});
test('모든 테마: 바탕은 밝고, 단추 글자는 4.5:1 이상', () => {
  for (const [name, bg, ac] of Object.values(THEMES)) { assert.ok(lum(bg) >= 0.6, name); assert.ok(contrast(ac, inkOn(ac)) >= 4.5, name); }
});
test('어두운 바탕은 저절로 밝혀진다', () => {
  const [b, changed] = brighten('#1b2a4a'); assert.ok(changed); assert.ok(lum(b) >= 0.6);
  assert.deepEqual(brighten('#f4f4f1'), ['#f4f4f1', false]);
});
