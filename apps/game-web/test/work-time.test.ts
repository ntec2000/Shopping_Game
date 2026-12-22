import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayOf, docOf, readSet, sealOf, shifts, type Doc, type Shift } from '../src/talk/work-data.ts';
import { applyFix, CODE, forgot, lateOf, leaveDays, mondayOf, netOf, newCode, nowOf, planOn, proofOf, readPlan, restOf, setPlan, timeCsv, weekOf } from '../src/talk/work-time.ts';

const H = 3_600_000, M = 60_000, T = Date.parse('2026-12-21T09:00:00+09:00'), day = dayOf(T); // 월요일 9시
const s = (user: string, a: number, b: number): Shift => ({ user, day: dayOf(a), in: a, out: b });
const doc = (v: Partial<Doc>): Doc => ({ key: '@a|1', by: '@a', at: 1, kind: 'leave', title: '', body: '', line: ['@b'], from: 0, to: 0, amount: 0, ...v });
const none = readPlan(undefined), week = setPlan(none, [1, 2, 3, 4, 5], [540, 1080], 0, 0, day);

test('근무표: 매주, 정한 날짜, 밤을 넘기는 근무, 이상한 값', () => {
  assert.deepEqual(planOn(week, day), { from: T, to: T + 9 * H });
  assert.equal(planOn(week, day + 5), null);
  const night = setPlan(week, [1], [1320, 360], day, day + 7, day);
  assert.deepEqual([planOn(night, day), planOn(night, day + 7), planOn(night, day + 14)], [{ from: T + 13 * H, to: T + 21 * H }, { from: T + 181 * H, to: T + 189 * H }, { from: T + 336 * H, to: T + 345 * H }]);
  assert.equal(planOn(setPlan(week, [1], null, day, day, day), day), null, '쉬는 날로 바꾼 날');
  assert.deepEqual(readPlan({ week: [[1, 1], [0, 9999], 'x', [540, 1080]], days: { bad: [1, 2], '2026-12-21': 'x' } }), { week: [null, null, null, [540, 1080], null, null, null], days: { '2026-12-21': null } });
  assert.equal(mondayOf(day + 6), day);
});
test('쉬는 시간: 오래 있던 사람이 덜 일한 것이 되지 않는다', () => {
  assert.deepEqual([4, 4.25, 4.5, 8, 8.5, 9, 12].map((x) => (x * H - restOf(x * H)) / H), [4, 4, 4, 7.5, 8, 8, 11]);
  for (let m = 0, last = 0; m < 960; m++) { const n = m * M - restOf(m * M); assert.ok(n >= last); last = n; }
  assert.equal(netOf(s('@a', T, 0), true), 0, '퇴근 기록이 없으면 세지 않는다');
});
test('주 근무 시간, 지각, 지금 상태, 잊었을 때', () => {
  const all = [s('@a', T - 24 * H, T - 15 * H), s('@a', T + 12 * M, 0)], now = T + 5 * H;
  assert.equal(weekOf(all, '@a', now, false), 5 * H - 12 * M, '지난주 일요일은 빼고 지금까지');
  assert.deepEqual([lateOf(all[1]!, all, week, []), lateOf(all[1]!, all, week, [doc({ from: T, to: T })]), lateOf(all[1]!, all, none, [])], [12, 0, 0]);
  const of = (list: Shift[], t: number, l: Doc[] = []) => nowOf('@a', list, week, l, t);
  assert.deepEqual([of(all, now), of([{ ...all[1]!, away: true }], now), of([], T - H), of([], T + H), of([], T + 10 * H), of([], T, [doc({ from: T, to: T })]), of([s('@a', T, T + H)], now), nowOf('@a', [], none, [], T)], ['work', 'away', 'soon', 'absent', 'none', 'leave', 'done', 'none']);
  assert.deepEqual([forgot('@a', [], week, [], T + 9 * M), forgot('@a', [], week, [], T + 11 * M)?.v, forgot('@a', [], week, [doc({ from: T, to: T })], T + 11 * M), forgot('@a', [s('@a', T, 0)], week, [], T + 9 * H + 11 * M)?.v, forgot('@a', [s('@a', T, T + 9 * H)], week, [], T + 10 * H)], [null, 'in', null, 'out', null]);
});
test('연차: 반차는 0.5일, 쉬는 날과 빼지 않는 휴가는 세지 않는다', () => {
  const docs = [doc({ from: T, to: T + 6 * 24 * H }), doc({ from: T, to: T, how: 'am' }), doc({ from: T, to: T + 48 * H, how: 'off' }), doc({ by: '@b', from: T, to: T })];
  assert.equal(leaveDays(docs, '@a', none, 2026), 4.5); // 12월 25일(성탄절)은 빼고 센다
  assert.equal(leaveDays(docs, '@a', setPlan(none, [6], [540, 1080], 0, 0, day), 2026), 1, '토요일에만 일하는 사람');
  assert.equal(leaveDays(docs, '@a', none, 2027), 0);
});
test('고치기: 그날 기록만 바꾸고 고치기 전 것을 남긴다', () => {
  const all = [s('@a', T, 0), s('@b', T, T + H), s('@a', T + 24 * H, T + 25 * H)], out = applyFix(all, [{ by: '@a', from: T - H, to: T + 8 * H }]);
  assert.deepEqual(out.map((x) => [x.user, x.in, x.was?.length]), [['@a', T - H, 1], ['@b', T, undefined], ['@a', T + 24 * H, undefined]]);
  assert.deepEqual(applyFix(out, [{ by: '@a', from: T, to: T + 9 * H }]).find((x) => x.user === '@a')!.was, [all[0]], '두 번 고쳐도 처음 기록이 남는다');
});
test('매장 QR: 확인 글이 있는 출근만 확인됨, 남의 값은 맞지 않는다', async () => {
  const e = (id: string, v: string, at: number) => ({ id, v, at, sender: '@a' }), x = shifts([e('$1', 'in', T), e('$2', 'out', T + H), e('$3', 'in', T + 2 * H)], new Set(['$1']));
  assert.deepEqual(x.map((y) => [y.qr, y.qrOut]), [[true, undefined], [undefined, undefined]]);
  const code = newCode(); assert.equal(CODE.exec(`https://x.kr/#/work/!a%3Ab/in/${code}`)?.[1], code); assert.equal(CODE.exec('ABCDEFG1'), null);
  assert.notEqual(await proofOf(code, '@a', '!r'), await proofOf(code, '@b', '!r'));
});
test('반차는 봉인에 들어가고, 예전 문서의 봉인은 그대로다', async () => {
  const e = { id: '1', by: '@a', at: 1, v: { kind: 'leave', title: 'x', line: ['@b'], from: 1, to: 2 } }, a = docOf(e), b = docOf({ ...e, v: { ...e.v, how: 'am' } });
  assert.notEqual(await sealOf(a), await sealOf(b));
  assert.equal(await sealOf(a), [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(['@a|1', 'leave', 'x', '', ['@b'], 1, 2, 0]))))].map((y) => y.toString(16).padStart(2, '0')).join(''));
  assert.deepEqual([readSet({}).rest, readSet({}).qr, readSet({ people: { '@a': { off: 15.5 }, '@b': { off: -1 } } }).people], [true, false, { '@a': { dept: '', title: '', off: 15.5 }, '@b': { dept: '', title: '' } }]);
});
test('표: 이름이 셈식으로 실행되지 않는다', () => {
  const t = timeCsv([s('@a', T, T + 9 * H)], { rest: true, name: () => '=1+1', late: () => 3, leave: [], over: [] });
  assert.match(t, /"'=1\+1","2026-12-21","09:00","18:00","60","8.00","","","","지각 3분"/);
});

test('근태 1단계: 공휴일은 연차에서 빼고, 조퇴·결근을 센다', async () => {
  const w = await import('../src/talk/work-time.ts'), { dayOf } = await import('../src/talk/work-data.ts'), { isHoliday } = await import('../src/talk/app/holidays.ts');
  assert.equal(isHoliday('2027-09-15'), true); assert.equal(isHoliday('2027-09-17'), false);
  const none = w.readPlan({}), at = (iso: string) => Date.parse(iso);
  const doc = { by: '@a:x', from: at('2027-09-13T00:00:00Z'), to: at('2027-09-17T00:00:00Z') } as Parameters<typeof w.leaveDays>[0][number];
  assert.equal(w.leaveDays([doc], '@a:x', none, 2027), 2); // 9/13 월, 9/17 금만 (9/14~16 추석)
  const p = w.readPlan({ week: [null, [540, 1080], [540, 1080], null, null, null, null] }); // 월·화 9~18시
  const mon = dayOf(at('2027-09-20T03:00:00Z')), shift = { user: '@a:x', day: mon, in: at('2027-09-20T00:00:00Z'), out: at('2027-09-20T07:30:00Z') }; // 9시~16:30 KST
  assert.equal(w.earlyOf(shift, [shift], p, []), 90); assert.equal(w.earlyOf({ ...shift, out: at('2027-09-20T08:55:00Z') }, [shift], p, []), 0);
  assert.deepEqual(w.absentDays('@a:x', [shift], p, [], at('2027-09-20T00:00:00Z') - 9 * 3_600_000, at('2027-09-22T15:00:00Z'), at('2027-09-23T00:00:00Z')), [mon + 1]);
});

test('근태 2단계: 야간·휴일·연장 시간', async () => {
  const { extraOf } = await import('../src/talk/work-time.ts');
  const at = (iso: string) => Date.parse(iso);
  const night = extraOf(s('@a', at('2026-12-21T12:00:00Z'), at('2026-12-21T23:00:00Z')), false); // 월요일 21시~다음 날 8시(한국)
  assert.equal(night.night, 8 * H); assert.equal(night.over, 3 * H); assert.equal(night.holiday, 0);
  const xmas = extraOf(s('@a', at('2026-12-25T00:00:00Z'), at('2026-12-25T04:00:00Z')), false); // 성탄절 9~13시
  assert.deepEqual(xmas, { night: 0, holiday: 4 * H, over: 0 });
  assert.deepEqual(extraOf(s('@a', at('2026-12-21T00:00:00Z'), 0), true), { night: 0, holiday: 0, over: 0 });
});
