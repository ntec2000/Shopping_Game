import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bgOk } from '../src/ui/bg.ts';

const read = (f: string) => readFileSync(fileURLToPath(new URL(`../src/${f}`, import.meta.url)), 'utf8');
const css = read('bg.css').replace(/\/\*[\s\S]*?\*\//g, '');

test('저사양 기기와 데이터 절약에서는 배경 효과를 끈다', () => {
  assert.equal(bgOk({ deviceMemory: 8, hardwareConcurrency: 8 }), true);
  assert.equal(bgOk({}), true); // 값을 알려 주지 않는 기기
  assert.equal(bgOk({ hardwareConcurrency: 4 }), true); // 아이폰
  assert.equal(bgOk({ deviceMemory: 2, hardwareConcurrency: 8 }), false);
  assert.equal(bgOk({ deviceMemory: 4, hardwareConcurrency: 2 }), false);
  assert.equal(bgOk({ connection: { saveData: true } }), false);
});

test('배경은 스스로 계속 움직이지 않는다', () => {
  assert.doesNotMatch(css, /infinite|alternate/);
  const calm = css.indexOf('@media (prefers-reduced-motion: no-preference)');
  assert.ok(calm > 0 && !/animation|transition/.test(css.slice(0, calm)), '움직임은 동작 줄이기를 켜지 않은 때에만');
  for (const [, body] of css.matchAll(/from \{([^}]*)\}/g)) for (const p of body!.split(';').map((x) => x.split(':')[0]!.trim()).filter(Boolean)) assert.ok(['opacity', 'transform'].includes(p), p);
});

test('가장 진한 자리에서도 옅은 글자가 4.5:1을 넘는다', () => {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const of = (name: string) => rgb(new RegExp(`--${name}: (#[0-9a-f]{6})`).exec(read('design.css'))![1]!);
  const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v * k + b[i]! * (1 - k));
  const lum = (c: number[]) => c.map((v) => { const x = v / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i]!, 0);
  const bg = mix([16, 16, 16], of('lime-wash'), 13 / 255), ratio = (lum(bg) + .05) / (lum(of('ink-3')) + .05); // 블롭이 가장 진하다. 입자의 가장 진한 점까지 겹친 값
  assert.ok(ratio >= 4.5, `대비 ${ratio.toFixed(2)}`);
  assert.doesNotMatch(css, /var\(--lime\)/, '바탕에는 옅은 연두(--lime-wash)만');
  assert.match(css, /:not\(\.big-ui, \[style\*='--theme-bg'\]\)/, '쉬운 화면과 고른 테마에서는 끈다');
});
