import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Colors } from '../src/talk/own-data.ts';
import { APP_ONLY, THEME_GROUPS, THEMES } from '../src/talk/themes.ts';
import { contrast, inkOn, palette } from '../src/talk/palette.ts';
/** 앱에서 글자로 쓰는 색이 모든 바탕 위에서 4.5:1 이상인지 */
function check(name: string, a: Readonly<Colors>) {
  const v = palette(a[0], a[1]).vars, p = palette(...a).vars;
  assert.ok(v && contrast(p['--on-lime']!, p['--lime']!) >= 4.5, `${name} 단추`);
  for (const ink of ['--ink', '--ink-2', '--ink-3', '--lime-ink']) for (const bg of ['--bg', '--surface', '--surface-2']) assert.ok(contrast(p[ink]!, p[bg]!) >= 4.5, `${name} ${ink} ${bg} ${a.join(' ')}`);
  for (const ink of ['--ink', '--ink-2', '--ink-3', '--lime-ink']) assert.ok(contrast(p[ink]!, p['--lime-wash']!) >= 4.5, `${name} ${ink} wash ${a.join(' ')}`);
}
test('테마가 묶음에 빠짐없이 한 번씩 들어 있다', () => { const keys = THEME_GROUPS.flatMap(([, k]) => k); assert.deepEqual([...keys].sort(), Object.keys(THEMES).sort()); assert.ok(palette(THEMES.night![1], THEMES.night![2]).dark); assert.ok(!palette(THEMES.basic![1], THEMES.basic![2]).dark); });
test('모든 테마의 글자와 단추가 읽힌다', () => { for (const [name, ...c] of Object.values(THEMES)) check(name, c); });
test('사진 팔레트 테마: 어두운 상자 위 글자와 강조색도 읽히고, 보라는 까까바 앱 전용에만 있다', () => {
  const six = Object.entries(THEMES).filter(([, t]) => t[5]); assert.equal(six.length, 33); assert.equal(new Set(Object.values(THEMES).map((t) => t[0])).size, Object.keys(THEMES).length, '이름이 겹침');
  for (const [k, [name, ...c]] of six) {
    const p = palette(...c).vars; for (const ink of ['#ffffff', p['--lime-up']!]) assert.ok(contrast(ink, p['--deep']!) >= 4.5, `${name} 상자 ${ink}`);
    assert.ok(contrast(p['--ink']!, p['--mark']!) >= 4.5, `${name} 형광펜`); assert.equal(p['--bg'], c[0], k); assert.equal(p['--lime'], c[1], k);
  }
  assert.deepEqual(THEME_GROUPS.find(([g]) => g === APP_ONLY)![1], ['violet', 'amethyst', 'lavender']);
});
test('아무 색이나 골라도 글자가 읽힌다', () => {
  let s = 7; const hex = () => { s = (s * 1103515245 + 12345) % 2147483648; return '#' + (s % 16777216).toString(16).padStart(6, '0'); };
  for (let i = 0; i < 3000; i++) check('고른 색', [hex(), hex(), i % 2 ? hex() : '', i % 3 ? hex() : '', ...(i % 5 ? [] : [hex(), hex(), hex(), hex()])] as unknown as Colors);
  assert.equal(palette('#ffffff', '#d8f34e', '', '#ffffff').fixed, true); assert.equal(inkOn('#d8f34e'), '#101010'); assert.equal(inkOn('#1b1b1e'), '#ffffff');
});
