import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanAlarm, clockText, dueAlarms, nextRing, readAlarms, setAlarm } from '../src/talk/app/alarm.ts';
const at = (d: number, h: number, m: number, s = 0) => new Date(2026, 11, d, h, m, s).getTime(); // 2026-12-20은 일요일
const base = { id: 'a1', h: 7, m: 30, days: [] as number[] };

test('한 번짜리는 다음 그 시각에 한 번만', () => {
  const [a] = setAlarm([], base, at(20, 8, 0)); assert.equal(a!.once, at(21, 7, 30)); assert.equal(nextRing(a!, at(20, 8, 0)), at(21, 7, 30)); assert.equal(nextRing(a!, at(21, 7, 30)), null);
  assert.equal(setAlarm([], base, at(20, 7, 0))[0]!.once, at(20, 7, 30));
});
test('요일 알람과 맞춤 알람', () => {
  const [w] = setAlarm([], { ...base, days: [1, 5, 5, 9] }, at(20, 8, 0)); assert.deepEqual(w!.days, [1, 5]); assert.equal(nextRing(w!, at(21, 7, 30)), at(25, 7, 30));
  const [e] = setAlarm([], { id: 'e', h: 9, m: 0, every: 50, until: 11 * 60, days: [0] }, at(20, 8, 0));
  assert.equal(nextRing(e!, at(20, 8, 0)), at(20, 9, 0)); assert.equal(nextRing(e!, at(20, 9, 0)), at(20, 9, 50)); assert.equal(nextRing(e!, at(20, 10, 40)), at(27, 9, 0));
  assert.throws(() => setAlarm([], { id: 'e', h: 9, m: 0, every: 50, until: 100 }, 0));
});
test('울릴 때만 울리고 오래 지난 것은 건너뛴다', () => {
  const l = setAlarm([], base, at(20, 7, 0));
  assert.equal(dueAlarms(l, at(20, 7, 29, 59), at(20, 7, 30, 1)).length, 1); assert.equal(dueAlarms(l, at(20, 7, 30, 1), at(20, 7, 30, 2)).length, 0); assert.equal(dueAlarms(l, at(20, 7, 0), at(20, 9, 0)).length, 0);
  assert.equal(dueAlarms([{ ...l[0]!, on: false }], at(20, 7, 29), at(20, 7, 30, 1)).length, 0);
});
test('이상한 값은 버리거나 고친다', () => {
  assert.equal(cleanAlarm({ id: 'x', h: 24, m: 0 }), null); assert.equal(cleanAlarm({ id: '<b>', h: 1, m: 0 }), null); assert.equal(readAlarms('x').length, 0);
  assert.equal(cleanAlarm({ id: 'x', h: 1, m: 0, every: 1 })!.every, 5); assert.equal(clockText(3_723_000), '1:02:03'); assert.equal(clockText(61_000), '01:01');
});
