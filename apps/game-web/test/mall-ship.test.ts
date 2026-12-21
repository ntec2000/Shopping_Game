import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BACK_MS, nextOf, parcelBody, shipActions, shipFee } from '../src/mall/ship.ts';
const rule = { base: 3000, freeFrom: 50000, jeju: 4000, island: 6000, islandZips: ['63365', '40200'] };
test('배송비: 무료 기준은 기본 배송비만, 섬 우편번호가 제주보다 먼저', () => {
  const fee = (zip: string, goods: number, r = rule) => { const f = shipFee(r, zip, goods); return [f.zone, f.base, f.surcharge, f.total]; };
  assert.deepEqual(fee('08507', 49999), ['basic', 3000, 0, 3000]); assert.deepEqual(fee('08507', 50000), ['basic', 0, 0, 0]);
  assert.deepEqual(fee('63001', 50000), ['jeju', 0, 4000, 4000]); assert.deepEqual(fee('63365', 100), ['island', 3000, 6000, 9000]); assert.deepEqual(fee('08507', 0, { ...rule, freeFrom: 0 }), ['basic', 3000, 0, 3000]);
});
test('배송 단계: 손님과 가게가 할 수 있는 일이 다르다', () => {
  assert.equal(nextOf('shop', 'accepted', 'ship'), 'shipped'); assert.equal(nextOf('user', 'accepted', 'ship'), undefined); assert.equal(nextOf('shop', 'shipped', 'receive'), undefined); assert.equal(nextOf('shop', 'exchanging', 'reship'), 'shipped');
  const o = { status: 'delivered', shipping: { zip: '08507', zone: 'basic' as const, base: 0, surcharge: 0, total: 0, receivedAt: 1000 } };
  assert.deepEqual(shipActions('user', o, 1000 + BACK_MS), ['return', 'exchange']); assert.deepEqual(shipActions('user', o, 1001 + BACK_MS), []);
});
test('송장', () => { assert.deepEqual(parcelBody('cj', '1234-5678 90'), { carrier: 'cj', no: '1234567890' }); assert.throws(() => parcelBody('x', '1234567890')); assert.throws(() => parcelBody('cj', '123')); });
