import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
type Fn = (e?: unknown) => void;
const on: Record<string, Fn[]> = {}; let asked = 0;
const listen = (k: string, f: Fn) => { (on[k] ??= []).push(f); };
Object.assign(globalThis, { window: globalThis,
  addEventListener: listen, matchMedia: (q: string) => ({ matches: q.includes('coarse'), addEventListener: () => {} }),
  document: { fullscreenEnabled: true, fullscreenElement: null, addEventListener: listen, documentElement: { requestFullscreen: () => { asked++; return Promise.resolve(); } } },
});
const { startFull } = await import('../src/ui/fullscreen.ts');
test('화면을 아무리 눌러도 전체 화면이 저절로 켜지지 않는다', () => {
  startFull(); assert.ok(on.fullscreenchange?.length, '시험 환경에서 startFull이 실제로 돌았다');
  const menu = { closest: () => ({ tagName: 'A', getAttribute: () => '#/me' }) }, blank = { closest: () => null };
  for (const target of [menu, blank, menu]) for (const k of ['pointerdown', 'click']) for (const f of on[k] ?? []) f({ target });
  assert.equal(asked, 0);
});
test('전체 화면은 ⛶ 단추에서만 부른다', () => {
  const src = readFileSync(new URL('../src/ui/fullscreen.ts', import.meta.url), 'utf8');
  assert.equal(src.match(/enter\(\)/g)?.length, 1); assert.match(src, /onclick: \(\) => \{\s+const on = .*enter\(\)/);
});
