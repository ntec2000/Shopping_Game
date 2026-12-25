import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BACK_MS, nextOf, parcelBody, shipActions, shipFee } from '../src/mall/ship.ts';
import { cleanProduct, findProducts, nextSteps } from '../src/mall/product.ts';
const rule = { base: 3000, freeFrom: 50000, jeju: 4000, island: 6000, islandZips: ['63365', '40200'] };
test('배송비: 무료 기준은 기본 배송비만, 섬 우편번호가 제주보다 먼저', () => {
  const fee = (zip: string, goods: number, r = rule) => { const f = shipFee(r, zip, goods); return [f.zone, f.base, f.surcharge, f.total]; };
  assert.deepEqual(fee('08507', 49999), ['basic', 3000, 0, 3000]); assert.deepEqual(fee('08507', 50000), ['basic', 0, 0, 0]);
  assert.deepEqual(fee('63001', 50000), ['jeju', 0, 4000, 4000]); assert.deepEqual(fee('63365', 100), ['island', 3000, 6000, 9000]); assert.deepEqual(fee('08507', 0, { ...rule, freeFrom: 0 }), ['basic', 3000, 0, 3000]);
});
test('배송 단계: 손님과 가게가 할 수 있는 일이 다르다', () => {
  assert.equal(nextOf('shop', 'accepted', 'ship'), 'shipped'); assert.equal(nextOf('user', 'accepted', 'ship'), undefined); assert.equal(nextOf('shop', 'shipped', 'receive'), undefined); assert.equal(nextOf('shop', 'exchanging', 'reship'), 'shipped');
  const o = { status: 'delivered', shipping: { zip: '08507', zone: 'basic' as const, base: 0, surcharge: 0, total: 0, receivedAt: 1000 } };
  assert.deepEqual(shipActions('user', o, 1000 + BACK_MS), ['return', 'exchange']); assert.deepEqual(shipActions('user', o, 1001 + BACK_MS), ['return', 'exchange']);
});
test('송장', () => { assert.deepEqual(parcelBody('cj', '1234-5678 90'), { carrier: 'cj', no: '1234567890' }); assert.throws(() => parcelBody('x', '1234567890')); assert.throws(() => parcelBody('cj', '123')); });
test('분류: 있는 단계만 보이고, 대분류가 다르면 버린다', () => {
  const p = (path: string[], category = path[0]!) => cleanProduct({ id: path.join(), status: 'open', price: 1000, stock: 1, category, categoryPath: path }), all = [p(['식품', '가공식품', '잼']), p(['식품', '신선식품']), p(['주방'])];
  assert.deepEqual(nextSteps(all, ['식품']), ['가공식품', '신선식품']); assert.deepEqual(nextSteps(all, ['식품', '가공식품']), ['잼']); assert.deepEqual(nextSteps(all, ['주방']), []); assert.equal(p(['식품', '가공식품'], '주방').categoryPath, undefined);
  const q = { q: '', category: '식품', min: 0, max: 0, stock: false, off: false, sort: 'new' as const };
  assert.equal(findProducts(all, q, new Map(), 0).length, 2); assert.equal(findProducts(all, { ...q, sub: ['가공식품', '잼'] }, new Map(), 0).length, 1);
});
test('물건 문제: 하자는 3개월까지 버튼, 가게 답 기한은 토·일·공휴일을 뺀 영업일 2일', async () => {
  const { answerBy, DEFECT_MS } = await import('../src/mall/ship.ts');
  const got = 1_000; const o = (now: number) => shipActions('user', { status: 'delivered', shipping: { zip: '08507', zone: 'basic', base: 0, surcharge: 0, total: 0, receivedAt: got } }, now);
  assert.deepEqual(o(got + 30 * 86_400_000), ['return', 'exchange']); assert.deepEqual(o(got + DEFECT_MS + 1), []);
  const kst = (s: string) => Date.parse(s + '+09:00'), day = (t: number) => new Date(t + 9 * 3_600_000).toISOString().slice(0, 10);
  assert.equal(day(answerBy(kst('2026-12-21T10:00:00'))), '2026-12-23'); // 월 → 수
  assert.equal(day(answerBy(kst('2026-12-24T10:00:00'))), '2026-12-29'); // 목 → 성탄절·주말 빼고 다음 주 화
  assert.equal(day(answerBy(kst('2026-12-26T10:00:00'))), '2026-12-29'); // 토 → 화
});
test('아직 못 받았어요: 서버가 기한을 준 주문에만 보인다', () => {
  const ship = { zip: '08507', zone: 'basic' as const, base: 0, surcharge: 0, total: 0 };
  assert.deepEqual(shipActions('user', { status: 'shipped', shipping: ship }, 1), ['receive']); assert.deepEqual(shipActions('user', { status: 'shipped', shipping: { ...ship, autoAt: 9 } }, 1), ['receive', 'wait']); assert.deepEqual(shipActions('shop', { status: 'shipped', shipping: { ...ship, autoAt: 9 } }, 1), []);
});
