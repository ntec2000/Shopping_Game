import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newAnswers, type Help } from '../src/talk/care.ts';
import { putSeller, readSeller, readShop } from '../src/talk/app/shop.ts';
import { readCenter, shareOf, type Row } from '../src/talk/app/shop-center.ts';

const s = { ceo: '홍길동', no: '123-45-67891', mail: '', addr: '서울 금천구 시험로 1', tel: '02-123-4567' };
test('판매자 정보는 사업자등록번호가 맞고 빠진 것이 없을 때만 보인다', () => {
  assert.deepEqual(readSeller(s), s); assert.deepEqual(putSeller(s), s);
  for (const bad of [{ ...s, no: '123-45-67890' }, { ...s, ceo: '' }, { ...s, addr: ' ' }, { ...s, tel: 'javascript:1' }, null, 'x']) assert.equal(readSeller(bad), null);
  assert.equal(putSeller({ ceo: '', no: '', mail: ' ', addr: '', tel: '' }), null); assert.throws(() => putSeller({ ...s, no: '1' }), /사업자등록번호/); assert.throws(() => putSeller({ ...s, addr: '' }), /주소/);
  assert.equal(readShop({ cat: 'food', seller: { ...s, no: '0' } })?.seller ?? null, null);
});
test('운영자에게 보내는 실적은 그 가게의 이번 달만 길마다 더한다', () => {
  const r = (shop: string, day: string, ch: Row['ch'], won: number, back = 0): Row => ({ shop, day, ch, n: 1, won, back, got: won });
  assert.deepEqual(shareOf([r('a', '2026-12-01', 'gift', 100), r('a', '2026-12-31', 'gift', 50, 20), r('a', '2026-11-30', 'gift', 9), r('b', '2026-12-01', 'gift', 9), r('a', '2026-12-02', 'trip', 7)], 'a', '202612'), { gift: { n: 2, won: 150, back: 20 }, trip: { n: 1, won: 7, back: 0 } });
  assert.deepEqual(readCenter(null).share, []); assert.deepEqual(readCenter({ share: ['!a', 1] }).share, ['!a']);
});
test('마지막으로 본 뒤에 온 답만 알린다', () => {
  const h = (done: number | null) => ({ done }) as Help;
  assert.equal(newAnswers([h(null), h(5), h(9)], 5), 1); assert.equal(newAnswers([h(null)], 1), 0);
});
