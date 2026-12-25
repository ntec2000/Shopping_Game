// 메뉴 부품(docs/메뉴_패턴.md): 미끄러지는 자리 셈, 누르는 자리, 동작 줄이기, 경로 읽기
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { slide } from '../src/ui/ink.ts';

const src = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');

test('고른 표시는 옛 칸에서 출발해 새 칸에 멈춘다', () => {
  const a = { id: 'a', left: 10, width: 40 }, b = { id: 'b', left: 60, width: 80 };
  assert.deepEqual(slide(a, b), { x: -50, k: .5 });
  assert.equal(slide(undefined, a), null, '처음에는 움직이지 않는다');
  assert.equal(slide(a, { ...a, left: 30 }), null, '같은 칸이면 움직이지 않는다');
  assert.equal(slide({ ...a, width: 0 }, b), null, '숨어 있던 줄에서는 움직이지 않는다');
});

test('접는 메뉴와 옆 메뉴의 누르는 자리는 44px 이상', () => {
  const css = src('nav.css');
  for (const m of css.matchAll(/min-height: (\d+)px/g)) assert.ok(Number(m[1]) >= 44, m[0]);
});

test('동작 줄이기에서는 메뉴가 미끄러지지 않는다', () => {
  assert.match(src('nav.css'), /prefers-reduced-motion: reduce[\s\S]*\.drw \.mdl__box[\s\S]*transform: none/);
  assert.match(src('ui/ink.ts'), /prefersReducedMotion\(\)\) return/);
});

test('경로의 마지막 칸은 지금 화면이라고 읽힌다', () => { assert.match(src('ui/crumbs.ts'), /aria-current/); });
