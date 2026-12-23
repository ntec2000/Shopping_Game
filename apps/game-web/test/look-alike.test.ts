import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nearest, ratios, shapeOf, USUAL, type Pt } from '../src/talk/app/look-alike.ts';

/** 반듯한 얼굴 하나. 눈·코·입의 자리는 손으로 정했다 */
const face = (): Pt[] => {
  const p: Pt[] = Array.from({ length: 478 }, () => [0, 0] as Pt), at: Record<number, Pt> = { 234: [0, 50], 454: [80, 50], 10: [40, 0], 152: [40, 92], 33: [11, 42], 133: [25, 42], 362: [55, 42], 263: [69, 42], 159: [18, 40], 145: [18, 44], 386: [62, 40], 374: [62, 44], 172: [9, 74], 397: [71, 74], 105: [16, 29], 334: [64, 29], 129: [31, 58], 358: [49, 58], 2: [40, 66], 61: [27, 77], 291: [53, 77] };
  for (const [i, v] of Object.entries(at)) p[Number(i)] = v; return p;
};
test('나를 닮은 아바타: 막대는 늘 -1~1이고 이상한 값은 끝에서 멈춘다', () => {
  const p = face(); for (const v of Object.values(shapeOf(p))) assert.ok(v >= -1 && v <= 1);
  p[454] = [400, 50]; assert.equal(shapeOf(p).faceW, 1); // 너비가 터무니없이 넓을 때
  const wide = face(); wide[61] = [18, 77]; wide[291] = [62, 77]; assert.ok(shapeOf(wide).mouthW > shapeOf(face()).mouthW);
});
test('나를 닮은 아바타: 고개를 기울여도 비율이 같다', () => {
  const a = ratios(face()), c = Math.cos(.3), s = Math.sin(.3), b = ratios(face().map(([x, y]): Pt => [x * c - y * s, x * s + y * c]));
  for (const k of Object.keys(USUAL) as (keyof typeof a)[]) assert.ok(Math.abs(a[k] - b[k]) < 1e-9, k);
});
test('나를 닮은 아바타: 색은 가장 가까운 것', () => {
  assert.equal(nearest([240, 200, 170], ['#f9dcc4', '#8d5524']), 0); assert.equal(nearest([30, 30, 30], ['#d8b04a', '#2b2b2b']), 1);
});
