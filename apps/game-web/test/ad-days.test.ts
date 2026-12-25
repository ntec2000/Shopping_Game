import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adLeft, capOf, countAd, SLOT_CAP } from '../src/ui/ad-cap.ts';
import { dayOnly, slotPhase, spanDays, sumAds } from '../src/mall/ad-days.ts';

const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
test('하루 노출 횟수: 가게 광고 5번, 관리자 배너는 정했을 때만', () => {
  assert.equal(capOf({ id: 'slot-a' }), SLOT_CAP); assert.equal(capOf({ id: 'house' }), 0); assert.equal(capOf({ id: 'house', perDay: 2 }), 2);
  assert.equal(capOf({ id: 'house', perDay: -1 }), 0); assert.equal(capOf({ id: 'house', perDay: 1.5 }), 0);
  const s = store(), ad = { id: 'house', perDay: 2 };
  countAd('house', s, '2026-12-25'); assert.ok(adLeft(ad, s, '2026-12-25'));
  countAd('house', s, '2026-12-25'); assert.ok(!adLeft(ad, s, '2026-12-25')); assert.ok(adLeft({ id: 'other', perDay: 1 }, s, '2026-12-25'));
  assert.ok(adLeft(ad, s, '2026-12-26'), '다음 날에는 다시 보인다');
  s.setItem('kkb-ad-seen', '{깨짐'); assert.ok(adLeft(ad, s, '2026-12-25')); assert.ok(adLeft(ad, null), '저장소가 없으면 막지 않는다');
});
test('여러 날 신청: 달과 해를 넘겨도 이어진다', () => {
  assert.deepEqual(spanDays('2026-12-30', 4), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']); assert.deepEqual(spanDays('2028-02-28', 2), ['2028-02-28', '2028-02-29']);
  assert.ok(dayOnly('FULL')); assert.ok(!dayOnly('SENSITIVE')); assert.ok(!dayOnly('RATE_LIMITED'));
});
test('광고 상태는 날짜로 나뉜다', () => {
  const d = '2026-12-25';
  assert.equal(slotPhase('approved', '2026-12-24', d), 'ended'); assert.equal(slotPhase('targeted', d, d), 'running'); assert.equal(slotPhase('approved', '2026-12-26', d), 'approved');
  assert.equal(slotPhase('rejected', '2026-12-24', d), 'rejected');
});
test('광고 합계에는 어림수뿐인 대상 광고를 넣지 않는다', () => {
  assert.deepEqual(sumAds([{ id: 'a', title: '', state: '', show: 40, click: 4 }, { id: 'b', title: '', state: '', show: 100, click: 50, targeted: true }, { id: 'c', title: '', state: '', show: null, click: null }]), { ads: 3, show: 40, click: 4, targeted: 1 });
});
