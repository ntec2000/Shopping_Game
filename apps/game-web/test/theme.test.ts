import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THEME_GROUPS, THEMES } from '../src/talk/own-data.ts';
import { contrast, inkOn, palette } from '../src/talk/palette.ts';
/** 앱에서 글자로 쓰는 색이 모든 바탕 위에서 4.5:1 이상인지 */
function check(name: string, a: readonly [string, string, string?, string?]) {
  const v = palette(...(a as [string, string])).vars, p = palette(a[0], a[1], a[2], a[3]).vars;
  assert.ok(v && contrast(p['--on-lime']!, p['--lime']!) >= 4.5, `${name} 단추`);
  for (const ink of ['--ink', '--ink-2', '--ink-3', '--lime-ink']) for (const bg of ['--bg', '--surface', '--surface-2']) assert.ok(contrast(p[ink]!, p[bg]!) >= 4.5, `${name} ${ink} ${bg} ${a.join(' ')}`);
  for (const ink of ['--ink', '--lime-ink']) assert.ok(contrast(p[ink]!, p['--lime-wash']!) >= 4.5, `${name} ${ink} wash ${a.join(' ')}`);
}
test('테마가 묶음에 빠짐없이 한 번씩 들어 있다', () => { const keys = THEME_GROUPS.flatMap(([, k]) => k); assert.deepEqual([...keys].sort(), Object.keys(THEMES).sort()); assert.ok(palette(THEMES.night![1], THEMES.night![2]).dark); assert.ok(!palette(THEMES.basic![1], THEMES.basic![2]).dark); });
test('모든 테마의 글자와 단추가 읽힌다', () => { for (const [name, ...c] of Object.values(THEMES)) check(name, c); });
test('아무 색이나 골라도 글자가 읽힌다', () => {
  let s = 7; const hex = () => { s = (s * 1103515245 + 12345) % 2147483648; return '#' + (s % 16777216).toString(16).padStart(6, '0'); };
  for (let i = 0; i < 3000; i++) check('고른 색', [hex(), hex(), i % 2 ? hex() : '', i % 3 ? hex() : '']);
  assert.equal(palette('#ffffff', '#d8f34e', '', '#ffffff').fixed, true); assert.equal(inkOn('#d8f34e'), '#101010'); assert.equal(inkOn('#1b1b1e'), '#ffffff');
});
