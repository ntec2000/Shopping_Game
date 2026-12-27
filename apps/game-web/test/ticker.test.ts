import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../src/news/ticker.ts', import.meta.url), 'utf8'), ads = readFileSync(new URL('../src/ui/ads.ts', import.meta.url), 'utf8');
// 실제 움직임은 브라우저에서 잰다(그림자 DOM과 줄 길이가 필요하다). 여기서는 되돌아가면 안 되는 약속만 본다
test('흐르는 한 줄: 화면에 붙기 전에 잰 0으로 움직이지 않고, 자리를 얻으면 다시 잰다', () => {
  assert.match(src, /if \(!half\) return;/); assert.match(src, /new ResizeObserver\(/); assert.doesNotMatch(src, /matches\(':focus-within'\)/);
});
test('광고 배너: 손가락으로 넘긴 뒤(pointercancel)에도 다시 넘어간다', () => { assert.match(ads, /\['pointercancel', false\]/); assert.doesNotMatch(ads, /'mouseenter'/); });
