import test from 'node:test';
import assert from 'node:assert/strict';
import { attendToday, effort } from '../src/perks/rules.ts';
const sum = (streak: number, todayClaimed = false) => ({ attendance: { streak, todayClaimed, rewards: [3000, 3000, 4000, 4000, 5000, 5000, 6000], periodLabel: '', weekBonus: 70000 }, video: { todayVideos: 0, dailyLimit: 10, points: 400, adPoints: 50 } });
test('미션 줄은 서버가 실제로 주는 포인트를 알린다', () => {
  assert.equal(effort('attendance', sum(0)), '약 10초 · 3,000P');
  assert.equal(effort('attendance', sum(6)), '약 10초 · 76,000P'); // 7일째: 6,000 + 보너스
  assert.equal(attendToday(sum(7).attendance).base, 3000); // 8일째는 다시 1일째 값
  assert.equal(attendToday(sum(7, true).attendance).base, 6000);
  assert.equal(effort('video', sum(0)), '약 1분 · 최대 400P');
  assert.equal(effort('attendance', null), '약 10초'); // 값을 못 받으면 금액을 지어내지 않는다
  assert.equal(effort('mini', sum(0)), '약 1분');
  assert.equal(effort('없는 것', null), null);
});
