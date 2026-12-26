import { test } from 'node:test';
import assert from 'node:assert/strict';
import { later, sleep, type GameCtx } from '../src/games/kit.ts';
import { flush, globals } from './fake-dom.ts';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('게임의 생각·연출 대기를 한 번에 취소하고 종료 뒤에는 다시 예약하지 않는다', async (t) => {
  const timers = new Map<number, () => void>(), cleanups: (() => void)[] = []; let n = 0, called = 0;
  globals(t, { window: { setTimeout: (f: () => void) => { timers.set(++n, f); return n; } }, clearTimeout: (id: number) => timers.delete(id) });
  const c = { onDispose: (f: () => void) => cleanups.push(f) } as unknown as GameCtx;
  later(c, () => called++, 100); void sleep(200, c).then(() => called++);
  assert.equal(cleanups.length, 1); assert.equal(timers.size, 2);
  cleanups[0]!(); later(c, () => called++, 0); await flush();
  assert.equal(timers.size, 0); assert.equal(called, 0);
});
test('화면이 살아 있으면 예정된 콜백과 대기가 정상적으로 끝난다', async (t) => {
  const timers: (() => void)[] = []; let called = 0;
  globals(t, { window: { setTimeout: (f: () => void) => timers.push(f) }, clearTimeout: () => {} });
  const c = { onDispose: () => {} } as unknown as GameCtx;
  later(c, () => called++, 100); const p = sleep(200, c); timers.forEach((f) => f()); await p;
  assert.equal(called, 1);
});

test('3D 안내 타이머와 식당 점수 표시는 판 종료 정리에 포함된다', () => {
  const source = readFileSync(new URL('../src/games/3d/core.ts', import.meta.url), 'utf8');
  const part = source.slice(source.indexOf("  let timer = 0, last = '';"), source.indexOf('    stat(...kv)'));
  const timers = new Set<number>(), cleanups: (() => void)[] = [];
  const view = runInNewContext(`(() => { ${part} }; })()`, {
    c: { onDispose: (f: () => void) => cleanups.push(f) },
    scene: null, camera: null, renderer: null, el: null, cv: null, sun: null, hud: null,
    note: { textContent: '', classList: { add() {}, remove() {} } }, tr: (s: string) => s,
    clearTimeout: (id: number) => timers.delete(id), window: { setTimeout: () => { timers.add(1); return 1; } },
  });
  view.msg('안내'); assert.equal(timers.size, 1); cleanups.forEach((f) => f()); assert.equal(timers.size, 0);
  assert.match(readFileSync(new URL('../src/games/arc/cook.ts', import.meta.url), 'utf8'), /later\(c, \(\) => p\.remove\(\), 900\)/);
});
