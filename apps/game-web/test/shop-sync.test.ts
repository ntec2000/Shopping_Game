import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readMine, readShop, type Answer, type Book } from '../src/talk/app/shop.ts';
import { orderBody, stepsTo } from '../src/talk/app/shop-sync.ts';
import { REASONS } from '../src/talk/app/parcel.ts';

const base: Book = { order: 'book', shop: '!s:x', shopName: '가게', title: '반찬', price: 16_000, qty: 2, start: 5000, way: 'pickup', deal: '', group: '', kind: 'meetup', remind: [] };
const food: Book = { ...base, way: 'delivery', price: 13_000, dlv: { items: [{ name: '김밥', price: 5000, qty: 2 }], addr: '서울 어딘가 101호', note: '문 앞에 010-0000-0000', tip: 3000 } }, post: Book = { ...food, dlv: { ...food.dlv!, post: true } };
const ans = (x: Partial<Answer>): Answer => ({ order: 'yes', price: 0, start: 0, ...x }), acts = (...a: Parameters<typeof stepsTo>) => stepsTo(...a).map((s) => s[0]).join(' ');

test('서버에 보내는 주문: 합계가 맞고 주소와 요청 글은 없다', () => {
  for (const b of [base, food, post, { ...base, qty: 3, price: 10_000 }, { ...base, qty: 60, price: 60_000, way: 'visit' as const, stay: { kind: 'food' as const, end: 5000, people: 60 } }, { ...base, way: 'gift' as const, price: 19_000 }]) {
    const o = orderBody(b, 'sid', b.way === 'gift' ? '@a:x' : undefined); assert.equal(o.lines.reduce((n, l) => n + l.price * l.qty, o.tip), o.total); assert.ok(o.lines.every((l) => l.qty <= 20 && Number.isInteger(l.price)));
    assert.ok(!/서울|문 앞|010/.test(JSON.stringify(o)));
  }
  assert.deepEqual([orderBody(base, 's').at, orderBody(food, 's').at, orderBody({ ...base, way: 'visit', stay: { kind: 'stay', end: 9000, people: 2 } }, 's').until], [5000, undefined, 9000]);
});
test('상태 따라잡기: 놓친 단계까지, 내 몫만', () => {
  assert.equal(acts('placed', false, food, 'cook', ans({ order: 'cook' })), 'accept cook'); assert.equal(acts('placed', false, food, 'done', ans({ order: 'done' })), 'accept ship done'); assert.equal(acts('accepted', false, food, 'yes', ans({})), '');
  assert.deepEqual(stepsTo('accepted', false, post, 'out', ans({ order: 'out', courier: 'cj', no: '1234567890' })), [['ship', { carrier: 'cj', no: '1234567890' }]]); assert.equal(acts('accepted', false, post, 'done', ans({ order: 'done' })), 'done'); // 송장이 없는 택배는 보냄을 건너뛴다
  assert.equal(acts('placed', false, base, 'done', ans({ order: 'done' })), 'accept done'); assert.equal(acts('done', false, base, 'done', ans({ order: 'done' })), ''); assert.equal(acts('placed', false, base, 'no'), 'reject'); assert.equal(acts('accepted', false, base, 'no'), 'cancel'); assert.equal(acts('cooking', false, base, 'no'), 'cancel'); assert.equal(acts('accepted', true, base, 'no'), '');
  const b: Book = { ...post, back: { swap: false, why: Object.keys(REASONS)[0] as keyof typeof REASONS, more: '' } };
  assert.equal(acts('done', true, b, 'done', ans({ order: 'done' })), 'return'); assert.equal(acts('done', true, b, 'done', ans({ order: 'done', back: 'no' })), ''); assert.equal(acts('done', true, { ...b, back: { ...b.back!, swap: true } }, 'done'), '');
  assert.equal(acts('returning', false, b, 'done', ans({ order: 'done', back: 'ok' })), 'approve'); assert.equal(acts('returning', false, b, 'done', ans({ order: 'done', back: 'no' })), 'deny'); assert.equal(acts('refunded', false, b, 'done', ans({ order: 'done', back: 'ok' })), '');
});
test('번호는 모양이 맞을 때만 읽는다', () => {
  assert.equal((readMine({ ...base, oid: '12' }) as Book).oid, '12'); for (const oid of ['0', '1/x', 12, '']) assert.equal((readMine({ ...base, oid }) as Book).oid, undefined);
  const sid = '0123abcd-0123-4abc-8abc-0123456789ab'; assert.equal(readShop({ cat: 'food', sid })!.sid, sid); assert.equal(readShop({ cat: 'food', sid: '../x' })!.sid, undefined);
});
