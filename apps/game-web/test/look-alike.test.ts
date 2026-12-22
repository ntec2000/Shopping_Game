import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nearest, shapeOf, type Pt } from '../src/talk/app/look-alike.ts';

test('나를 닮은 아바타: 비율은 1 근처로 묶고, 색은 가장 가까운 것', () => {
  const p: Pt[] = Array.from({ length: 478 }, () => [0, 0] as Pt);
  const set = (i: number, x: number, y: number) => { p[i] = [x, y]; };
  set(234, 0, 50); set(454, 80, 50); set(10, 40, 0); set(152, 40, 100); // 너비 80, 높이 100
  set(33, 10, 40); set(133, 26, 40); set(362, 54, 40); set(263, 70, 40); // 눈 너비 16, 사이 28
  set(61, 25, 75); set(291, 55, 75); // 입 30
  const s = shapeOf(p); assert.equal(s.faceW, 1); assert.equal(s.eye, 1); assert.equal(s.gap, 1.15); assert.equal(s.mouth, 0.99);
  set(454, 300, 50); assert.equal(shapeOf(p).faceW, 1.15); // 이상한 값은 끝에서 멈춘다
  assert.equal(nearest([240, 200, 170], ['#f9dcc4', '#8d5524']), 0); assert.equal(nearest([30, 30, 30], ['#d8b04a', '#2b2b2b']), 1);
});
