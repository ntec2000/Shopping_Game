import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextParen } from '../src/talk/app/hash.ts';
import { CITIES, feels, fromNow, isNight, todayOf, type Day, type Hour } from '../src/ui/city-weather.ts';
import { periodOf } from '../src/health/health.ts';
import { readFileSync } from 'node:fs';

test('괄호 하나로 열고 닫는다', () => { assert.equal(nextParen(''), '('); assert.equal(nextParen('2×(5'), ')'); assert.equal(nextParen('2×(5-'), '('); assert.equal(nextParen('(5)'), '('); });
test('주는 일요일부터, 달은 끝날까지', () => {
  assert.deepEqual([periodOf('week', 0, '2026-12-25')[0], periodOf('week', 0, '2026-12-25').at(-1), periodOf('week', 1, '2026-12-25')[0]], ['2026-12-20', '2026-12-26', '2026-12-13']);
  assert.equal(periodOf('month', 10, '2026-12-31').length, 28); assert.equal(periodOf('month', 12, '2026-12-31')[0], '2025-12-01');
});
test('지난 시간은 빼고 체감 온도는 추울 때만', () => {
  const h = (at: string) => ({ at }) as Hour, now = Date.parse('2026-12-25T14:20:00+09:00');
  assert.deepEqual(fromNow([h('2026-12-25T13:00:00+09:00'), h('2026-12-25T14:00:00+09:00'), h('2026-12-25T15:00:00+09:00')], now).map((x) => x.at.slice(11, 13)), ['14', '15']);
  assert.equal(feels(-1, 4.9), -6); assert.equal(feels(20, 5), null); assert.equal(feels(-5, .5), null);
});
test('앱과 서버의 도시 목록이 같다', () => { const php = readFileSync(new URL('../../../deploy/talk/talk-api/Weather.php', import.meta.url), 'utf8'); assert.deepEqual([...php.matchAll(/'(\w+)' => \['\d{10}'/g)].map((m) => m[1]).sort(), Object.keys(CITIES).sort()); });
test('밤인지와 오늘 칸을 우리 시각으로 고른다', () => {
  const n = (t: string) => isNight(Date.parse(`${t}+09:00`));
  // 서울 동지 무렵 07:43~17:17, 하지 무렵 05:11~19:57
  assert.deepEqual(['2026-12-25T02:42', '2026-12-25T07:00', '2026-12-25T08:15', '2026-12-25T16:45', '2026-12-25T18:00', '2026-06-21T05:45', '2026-06-21T19:15', '2026-06-21T20:30'].map(n), [true, true, false, false, true, false, false, true]);
  const d = ['2026-12-25', '2026-12-26'].map((date) => ({ date }) as Day);
  assert.equal(todayOf(d, Date.parse('2026-12-26T00:30:00+09:00')).date, '2026-12-26'); assert.equal(todayOf(d, Date.parse('2026-12-28T00:30:00+09:00')).date, '2026-12-25');
});
