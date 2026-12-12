import test from 'node:test';
import assert from 'node:assert/strict';
import { levelOf, maskPrivate, monthlyTotals } from '../src/market/rules.ts';

test('레벨은 점수만', () => { assert.equal(levelOf(0).level, 1); assert.equal(levelOf(7).name, '꽃봉오리'); assert.equal(levelOf(500).next, null); });
test('전화·계좌 가림', () => {
  assert.equal(maskPrivate('문의 010-1234-5678'), '문의 010-****-****');
  assert.equal(maskPrivate('계좌 123-456-789012'), '계좌 ***-***-****');
  assert.equal(maskPrivate('2026년 12월'), '2026년 12월');
});
test('월별 합계', () => {
  const m = monthlyTotals([{ at: '2026-11-30T16:00:00Z', amount: 10 }, { at: '2026-11-29T00:00:00Z', amount: -5 }]);
  assert.deepEqual(m, [{ month: '2026-12', plus: 10, minus: 0 }, { month: '2026-11', plus: 0, minus: -5 }]);
});
