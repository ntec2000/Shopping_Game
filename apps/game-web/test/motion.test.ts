// 움직임 규칙(docs/움직임_규칙.md): 저절로 계속 움직이는 것이 늘지 않고, '동작 줄이기'가 모든 화면에서 지켜지게 막는다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../src', import.meta.url));
const css = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const q = join(dir, f); return statSync(q).isDirectory() ? css(q) : q.endsWith('.css') ? [q] : []; });
/** 계속 돌아도 되는 것: 불러오는 중, 전화·알람이 울리는 중, 게임이 도는 중(골목 식당 ark), 연 축하 카드 안, 펫 키우기 화면의 펫(pt) */
const OK = ['shimmer', 'st-spin', 'x-blink', 'gx-tumble', 'gc-breathe', 'gc-twinkle', 'gc-wave', 'gc-shine', 'ark-shake', 'ark-boil', 'pt-'];

test('저절로 계속 움직이는 것은 정해 둔 것뿐이다', () => {
  for (const f of css(src)) for (const [one] of readFileSync(f, 'utf8').matchAll(/[^\s:,{][^:,;{}]*\binfinite\b/g)) {
    if (one.startsWith('animation-') || /^(1|infinite)/.test(one.trim())) continue;
    assert.ok(OK.some((n) => one.includes(n)), `${f}: '${one}' 사용자가 누르지 않아도 계속 움직여요. docs/움직임_규칙.md를 보세요`);
  }
});

test("'동작 줄이기'면 모든 움직임이 한 번에 끝난다", () => {
  const rule = /prefers-reduced-motion: reduce\) \{\s*\*, \*::before, \*::after \{([^}]*)\}/.exec(readFileSync(join(src, 'styles.css'), 'utf8'))?.[1] ?? '';
  for (const part of ['animation-duration: .001ms !important', 'animation-iteration-count: 1 !important', 'transition-duration: .001ms !important']) assert.ok(rule.includes(part), part);
});
