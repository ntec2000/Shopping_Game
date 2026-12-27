import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, calc, conLines, daysTo, dLabel, exchange, ladder, showNum, SPELL, walk } from '../src/talk/app/hash.ts';
import { blockedSearch } from '../src/talk/app/safety.ts';

test('계산기: 순서, 괄호, 퍼센트, 함수, 틀린 식', () => {
  for (const [s, v] of [['1+2×3', 7], ['(1+2)×3', 9], ['10÷4', 2.5], ['0.1+0.2', .3], ['200×10%', 20], ['-3+5', 2], ['2×-3', -6], ['√9', 3], ['√(9+16', 5], ['sin30', .5], ['log100', 2], ['2(3+4)', 14], ['2^3', 8], ['-2^2', -4], ['1,000+1', 1001]] as const) assert.equal(calc(s), v, s);
  for (const s of ['', '1+', '1÷0', ')', '1..2', 'alert(1)', '√-1']) assert.equal(calc(s), null, s);
  assert.equal(showNum(1234567.5), '1,234,567.5');
});
test('날짜: 디데이와 며칠 뒤', () => { assert.equal(daysTo('2026-12-25', '2027-01-01'), 7); assert.equal(addDays('2026-12-25', 100), '2027-04-04'); assert.deepEqual([7, 0, -3].map(dLabel), ['D-7', 'D-DAY', 'D+3']); });
test('사다리: 언제나 한 사람에 하나씩 이어진다', () => {
  for (let n = 2; n <= 8; n++) for (let k = 0; k < 40; k++) { const l = ladder(n); for (const r of l) assert.ok(r.every((c, i) => c < n - 1 && (!i || c - r[i - 1]! > 1)));
    assert.equal(new Set(Array.from({ length: n }, (_, i) => walk(l, i).at(-1))).size, n); }
  for (let c = 0; c < 3; c++) assert.ok(ladder(4, () => .9).some((r) => r.length));
});
test('환율은 유로를 거쳐 바꾼다', () => { assert.equal(Math.round(exchange({ EUR: 1, USD: 1.25, KRW: 1500 }, 10, 'USD', 'KRW')!), 12000); assert.equal(exchange({ EUR: 1 }, 1, 'USD', 'EUR'), null); });
test('텍스트콘 줄 나누기', () => { assert.deepEqual(conLines('안녕'), { lines: ['안녕'], fits: true }); assert.deepEqual(conLines('오늘 저녁에 같이 밥 먹을래요').lines, ['오늘 저녁에 같이 밥', '먹을래요']); assert.equal(conLines('가\n나\n다\n라\n마').fits, false); assert.deepEqual(conLines('가'.repeat(13)).lines, ['가'.repeat(12), '가']); });
test('맞춤법 문제에는 빈칸이 하나씩 있다', () => assert.ok(SPELL.every(([q, a, b, why]) => q.split('___').length === 2 && a !== b && why)));
test('성인 검색은 막고 보통 말은 막지 않는다', () => { for (const s of ['야동', '성인 영상', '#야동', '야.동 섹스', 'porn', '토토']) assert.ok(blockedSearch(s), s); for (const s of ['분야 동향', '성인 신발', 'Essex', '계산기', '야구', '누드김밥', '자전거']) assert.ok(!blockedSearch(s), s); });
