import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pointStats } from '../src/api/point-stats.ts';
import { niceMax, ticks } from '../src/ui/pointchart.ts';

const now = Date.UTC(2026, 11, 18, 13, 0); // KST 12-18 22:00
const at = (daysAgo: number, h = 3) => new Date(Date.UTC(2026, 11, 18 - daysAgo, h)).toISOString(); // UTC 3시 = KST 12시
const e = (id: string, a: number, d: number, h?: number) => ({ id, at: at(d, h), amount: a, reason: '', balanceAfter: 0 });

test('날짜별 모은·쓴 포인트와 그날 끝 잔액 (KST)', () => {
  const led = [e('quiz:1', 300, 2), e('video:1', 200, 2), e('exchange:1', -100, 1), e('timer:1', 50, 0), e('merge:x', 400, 0), e('farm:1', 30, 1, 16)]; // 마지막: UTC 16시 = 다음 날 KST 1시
  const s = pointStats(led, 950, now, 7);
  assert.equal(s.days.length, 7);
  const d = Object.fromEntries(s.days.map((x) => [x.date, x]));
  assert.equal(d['2026-12-16'].earned, 500);
  assert.equal(d['2026-12-17'].spent, 100);
  assert.equal(d['2026-12-18'].earned, 80, 'KST로 날짜를 나눔 (UTC 17일 16시 = 18일)');
  assert.equal(d['2026-12-18'].balance, 950);
  assert.equal(d['2026-12-17'].balance, 470);
  assert.equal(d['2026-12-16'].balance, 570);
  assert.equal(d['2026-12-15'].balance, 70);
  assert.equal(s.periodEarned, 580); assert.equal(s.todayEarned, 80); assert.equal(s.lifetimeEarned, 580);
  assert.deepEqual(s.best, { date: '2026-12-16', earned: 500 });
  assert.deepEqual(s.spentBy, { coupon: 100, item: 0, other: 0 }); assert.equal(s.periodSpent, 100);
  assert.deepEqual(s.range, { from: '2026-12-12', to: '2026-12-18', days: 7 });
  assert.equal(pointStats([], 0, now, 999).days.length, 7);
  assert.equal(pointStats([], 0, now, 30).days.length, 30);
});

test('그래프 위쪽 눈금', () => {
  assert.equal(niceMax(4965), 6000);
  assert.equal(niceMax(1026), 2000);
  assert.equal(niceMax(0), 100);
  assert.equal(niceMax(48000), 60000);
  assert.equal(ticks(6000), 3); assert.equal(ticks(10000), 4); assert.equal(ticks(8000), 4); assert.equal(ticks(100), 4);
});

test('할인권 교환·아이템 구매는 차감되고 종류별로 나뉜다', () => {
  const x = (id: string, a: number, d: number, reason: string) => ({ ...e(id, a, d), reason });
  const s = pointStats([x('admin:1', 5000, 3, '지급'), x('exchange:a', -1000, 1, '교환: 까까바 1,000원 할인권'), x('exchange:b', -2000, 0, '교환: 게임 아이템 할인권 1장'),
    x('exchange:old', -1000, 20, '교환: 까까바 1,000원 할인권')], 1000, now, 7);
  assert.deepEqual(s.spentBy, { coupon: 1000, item: 2000, other: 0 }, '기간 밖(20일 전)은 빼고');
  assert.equal(s.periodSpent, 3000);
  assert.equal(s.days.at(-1)!.spent, 2000);
});
