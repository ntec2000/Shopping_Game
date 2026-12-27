import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cityOf, clockOf, findCities, WORLD } from '../src/talk/cities.ts';

const country = (cc: string) => new Intl.DisplayNames(['ko'], { type: 'region' }).of(cc)!;
test('도시 이름표가 겹치지 않고 시간대가 모두 진짜다', () => {
  assert.equal(new Set(WORLD.map((x) => x.id)).size, WORLD.length);
  for (const x of WORLD) { assert.ok(!x.id.includes(','), x.id); assert.notEqual(clockOf(x.tz, 'ko', { hour: '2-digit' })(0), '-', x.tz); }
});
test('기기가 아는 시간대마다 도시가 하나는 있다', () => {
  const canon = (z: string) => new Intl.DateTimeFormat('en', { timeZone: z }).resolvedOptions().timeZone, have = new Set(WORLD.map((x) => canon(x.tz)));
  assert.deepEqual(Intl.supportedValuesOf('timeZone').filter((z) => z.includes('/') && !z.startsWith('Etc/') && !have.has(canon(z))), []);
});
test('나라 이름, 한국어, 영어로 찾고 예전에 고른 값도 읽는다', () => {
  assert.ok(findCities('프랑스', country).some((x) => x.ko === '파리'));
  assert.equal(findCities('osaka', country)[0]!.ko, '오사카'); assert.equal(findCities('샌프란', country)[0]!.tz, 'America/Los_Angeles');
  assert.deepEqual(findCities('  ', country), []);
  assert.equal(cityOf('Asia/Shanghai')!.ko, '베이징'); assert.equal(cityOf('Asia/Tokyo')!.ko, '도쿄'); assert.equal(cityOf('없음'), undefined);
});
test('시각이 도시마다 맞다', () => {
  const at = Date.UTC(2026, 11, 24, 15, 0), hm = (id: string) => clockOf(cityOf(id)!.tz, 'ko', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })(at);
  assert.deepEqual(['KR:Seoul', 'GB:London', 'US:New York', 'NP:Kathmandu', 'AU:Sydney'].map(hm), ['00:00', '15:00', '10:00', '20:45', '02:00']);
});
