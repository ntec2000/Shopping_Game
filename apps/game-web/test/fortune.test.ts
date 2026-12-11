import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayPillar, personal, starSign, zodiacYear } from '../src/fortune/calc.ts';

test('일진: 2000-01-01은 무오일', () => { assert.equal(dayPillar(2000, 1, 1).name, '무오'); assert.equal(dayPillar(2000, 1, 1).el, '토'); });
test('띠는 입춘 기준', () => {
  assert.equal(zodiacYear(1990, 5, 17).animal, '말');
  assert.equal(zodiacYear(1990, 1, 20).animal, '뱀'); // 입춘 전은 앞 해
});
test('별자리 경계', () => { assert.equal(starSign(3, 21).name, '양자리'); assert.equal(starSign(12, 25).name, '염소자리'); });
test('같은 날 같은 생일이면 같은 결과, 음식 3개', () => {
  const a = personal({ y: 1990, m: 5, d: 17 }, new Date('2026-12-11T03:00:00Z')), b = personal({ y: 1990, m: 5, d: 17 }, new Date('2026-12-11T10:00:00Z'));
  assert.deepEqual(a, b); assert.equal(a.foods.length, 3); assert.ok(a.gua.no >= 1 && a.gua.no <= 64);
});
