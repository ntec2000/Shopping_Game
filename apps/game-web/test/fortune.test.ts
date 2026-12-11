import { test } from 'node:test';
import assert from 'node:assert/strict';
import KLC from 'korean-lunar-calendar';
import { fourPillars, castGua, GUA_BITS, gunghap, tojeong } from '../src/fortune/saju.ts';
import { suri, isGood, soundEl, flow } from '../src/fortune/name.ts';

test('사주: 일주는 만세력(korean-lunar-calendar)과 같다', () => {
  const c = new KLC();
  for (const [y, m, d] of [[1990, 5, 17], [2000, 1, 1], [1985, 12, 31], [2024, 2, 10], [1975, 8, 8], [2012, 2, 29]] as const) {
    c.setSolarDate(y, m, d);
    const day = c.getGapja().day.replace('일', '');
    assert.equal(fourPillars(y, m, d, -1).pillars[2]!.ko, day, `${y}-${m}-${d}`);
  }
});
test('사주: 년주는 입춘, 월주는 절기로 바뀐다', () => {
  const a = fourPillars(2024, 2, 10, -1).pillars;
  assert.equal(a[0]!.ko, '갑진'); assert.equal(a[1]!.ko, '병인');
  const b = fourPillars(2024, 2, 3, -1).pillars;
  assert.equal(b[0]!.ko, '계묘'); assert.equal(b[1]!.ko, '을축');
  assert.equal(fourPillars(2023, 12, 25, -1).pillars[1]!.ko, '갑자');
  const h = fourPillars(2024, 2, 10, 0).pillars[3]!; // 갑일 자시 = 갑자시
  assert.equal(h.ko, '갑자');
});
test('주역: 64괘가 모두 다르고 건·곤·기제가 맞다', () => {
  assert.equal(new Set(GUA_BITS).size, 64);
  assert.equal(castGua([7, 7, 7, 7, 7, 7]).name, '중천건');
  assert.equal(castGua([8, 8, 8, 8, 8, 8]).name, '중지곤');
  assert.equal(castGua([7, 8, 7, 8, 7, 8]).name, '수화기제');
  const g = castGua([9, 7, 7, 7, 7, 7]);
  assert.deepEqual(g.moving, [1]); assert.equal(g.changed!.name, '천풍구');
});
test('궁합·토정비결·성명학 계산', () => {
  assert.ok(gunghap({ yb: 0, ds: 0, sign: '양자리' }, { yb: 4, ds: 3, sign: '사자자리' }).score >= 88); // 쥐·용 삼합, 목→화 상생, 불·불
  assert.ok(gunghap({ yb: 0, ds: 0, sign: '양자리' }, { yb: 6, ds: 6, sign: '게자리' }).score < 62); // 자오충, 금극목
  const t = tojeong({ y: 1990, m: 4, d: 23 }, 2027);
  assert.match(String(t.code), /^[1-8][1-6][1-3]$/); assert.equal(t.months.length, 12);
  const s = suri([7], [9, 11]);
  assert.deepEqual(s.map((x) => x.n), [20, 16, 18, 27]);
  assert.equal(isGood(16), true); assert.equal(isGood(20), false); assert.equal(isGood(97), true);
  assert.equal(soundEl('김'), '목'); assert.equal(soundEl('민'), '수'); assert.equal(soundEl('하'), '토');
  assert.deepEqual(flow(['목', '화', '토']).steps, ['gen', 'gen']);
});
