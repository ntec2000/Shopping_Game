import { test } from 'node:test';
import assert from 'node:assert/strict';
import { daysTo, ddayText, legacyDay, publicDays, readDays, sortDays } from '../src/talk/ddays.ts';

const NOW = Date.parse('2026-12-23T03:00:00Z'); // 한국 12월 23일 정오
test('D-Day: 매년 반복·남은 날·지난 날, 공개본에는 태어난 해와 나만 보기가 없다', () => {
  const [birth, trip, met, mine] = readDays([{ k: 'birth', t: '생일', on: '1964-12-25', r: true }, { k: 'own', t: '여행', on: '2026-12-30', r: false }, { k: 'own', t: '만난 날', on: '2026-12-21', r: false }, { k: 'own', t: '비밀', on: '2027-01-01', r: false, me: true }]);
  assert.equal(ddayText(birth!, NOW), 'D-2'); assert.equal(ddayText(trip!, NOW), 'D-7'); assert.equal(ddayText(met!, NOW), 'D+3');
  assert.equal(ddayText({ k: 'birth', t: '생일', on: '1964-12-23', r: true }, NOW), 'D-Day');
  assert.equal(daysTo({ k: 'wed', t: '결혼기념일', on: '2000-12-01', r: true }, NOW), 343); // 지났으면 내년
  const pub = publicDays([birth!, trip!, mine!]);
  assert.equal(pub.length, 2); assert.equal(pub[0]!.on, '--12-25'); assert.ok(!JSON.stringify(pub).includes('1964'));
  assert.deepEqual(readDays(pub).map((x) => x.on), ['--12-25', '2026-12-30']); // 남의 공개본도 읽힌다
  assert.deepEqual(legacyDay([birth!], NOW), { t: '생일', on: '2026-12-25' }); // 옛 앱에도 해 없이
  assert.equal(sortDays([trip!, { ...met!, top: true }], NOW)[0]!.t, '만난 날');
  assert.equal(readDays(Array.from({ length: 12 }, () => trip)).length, 10);
  assert.equal(readDays([{ t: 'x', on: '2026-02-30' }, { t: '', on: '2026-01-01' }, { t: 'y', on: '--01-01', r: false }]).length, 0);
});
