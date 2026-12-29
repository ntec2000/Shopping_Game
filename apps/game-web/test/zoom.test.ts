import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fence, MAX, pinch } from '../src/ui/zoom-math.ts';
test('핀치 줌: 손가락 밑의 자리가 그대로 있고, 놓으면 화면 안에 머문다', () => {
  const v = pinch({ s: 1, x: 0, y: 0 }, { x: 50, y: 20 }, { x: 50, y: 20 }, 2); assert.deepEqual(v, { s: 2, x: -50, y: -20 }); assert.equal((50 - v.x) / v.s, 50);
  assert.equal(pinch(v, { x: 0, y: 0 }, { x: 0, y: 0 }, 100).s, MAX); assert.deepEqual(fence({ s: .8, x: 9, y: 9 }, 100, 100, 100, 100), { s: 1, x: 0, y: 0 });
  assert.deepEqual(fence({ s: 2, x: 999, y: -999 }, 300, 200, 300, 600), { s: 2, x: 150, y: 0 }, '세로로 남는 그림은 가운데에 둔다');
});
test('두 손가락 확대는 모든 화면에서 된다: touch-action이 확대를 막지 않는다', () => {
  const src = new URL('../src/', import.meta.url), bad: string[] = [];
  for (const f of readdirSync(src, { recursive: true }) as string[]) if (/\.(css|ts)$/.test(f) && !f.endsWith('ui/zoom.css')) // 큰 사진 보기는 제 확대가 있다
    for (const m of readFileSync(new URL(f, src), 'utf8').matchAll(/(?:touch-action: |touchAction\s*[=:]\s*')([a-z -]+)/g)) if (!/pinch-zoom|manipulation|auto/.test(m[1]!)) bad.push(`${f}: ${m[1]}`);
  assert.deepEqual(bad, []); assert.doesNotMatch(readFileSync(new URL('../index.html', import.meta.url), 'utf8'), /user-scalable=no|maximum-scale/);
});
