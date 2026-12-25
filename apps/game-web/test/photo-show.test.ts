import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bricks, slidePct } from '../src/ui/bricks.ts';
import { blank, cleanBlock, cleanPage } from '../src/mall/blocks.ts';

test('메이슨리: 가장 짧은 줄에 놓고 겹치지 않는다', () => {
  const { at, height } = bricks([1.5, 1, 1, .75], 208, 2, 8);
  assert.deepEqual(at.map((b) => [b.x, b.y, b.h]), [[0, 0, 150], [108, 0, 100], [108, 108, 100], [0, 158, 75]]); assert.equal(height, 233);
  assert.deepEqual(bricks([], 208, 2, 8), { at: [], height: 0 });
  assert.deepEqual(bricks([NaN, 0, 9, .01], 208, 2, 8).at.map((b) => b.h), [100, 100, 180, 60], '모르는 비율은 정사각형, 너무 길거나 납작하면 자른다');
  const many = bricks(Array.from({ length: 60 }, (_, i) => .5 + (i * 7 % 13) / 10), 320, 3, 4).at;
  for (const [i, a] of many.entries()) for (const b of many.slice(i + 1)) assert.ok(a.x + a.w <= b.x + 1e-6 || b.x + b.w <= a.x + 1e-6 || a.y + a.h <= b.y + 1e-6 || b.y + b.h <= a.y + 1e-6);
});
test('전후 비교 손잡이는 사진 밖으로 나가지 않는다', () => { assert.deepEqual([slidePct(-5, 0, 200), slidePct(150, 100, 200), slidePct(999, 0, 200), slidePct(3, 0, 0)], [0, 25, 100, 50]); });
test('사진 블록은 정해진 모양만 남긴다', () => {
  const a = 'uploads/a.webp', b = 'uploads/b.webp';
  assert.deepEqual(cleanBlock({ t: 'compare', src: [a, 'https://evil/x.png', b], cap: '벽지', x: 1 }), { t: 'compare', src: [a], cap: '벽지' }); // 두 칸까지만 보고 나쁜 주소는 버린다
  assert.equal(blank(cleanBlock({ t: 'compare', src: [a] })!), true); assert.equal(blank(cleanBlock({ t: 'compare', src: [a, b] })!), false);
  assert.deepEqual(cleanBlock({ t: 'spots', src: a, spots: [[-3, 50.4, '의자', '참나무'], ['1', NaN, 5, null], 'x'] }), { t: 'spots', src: a, alt: '', spots: [[0, 50, '의자', '참나무'], [50, 50, '', '']] });
  assert.equal((cleanPage([{ t: 'spots', src: a, spots: Array(9).fill([1, 1, 'a', '']) }])[0] as { spots: unknown[] }).spots.length, 6);
});
