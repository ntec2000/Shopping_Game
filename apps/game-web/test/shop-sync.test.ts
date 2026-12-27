import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readMine, readShop, type Answer, type Book } from '../src/talk/app/shop.ts';
import { dealBody, onServer, orderBody, slotLeft, slotSpan, slotted, slotTimes, stepsTo } from '../src/talk/app/shop-sync.ts';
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
test('서버에 올릴 특가: 수량이 있는 것과 픽업 공동구매만', () => {
  const d = { id: 'kkb1.a', title: '반찬', was: 10_000, now: 8000, until: 9e12, left: 5, goal: 0, way: 'pickup' as const };
  assert.deepEqual(dealBody('s', d, 'truck', '독산동'), { shop: 's', kind: 'truck', title: '반찬', was: 10_000, steps: [{ goal: 1, now: 8000 }], stock: 5, perPerson: 5, until: 9e12, area: '독산동', cat: 'truck' });
  const g = dealBody('s', { ...d, left: 0, goal: 10, steps: [{ goal: 20, now: 7000 }] }, 'food', 'x')!; assert.equal(g.kind, 'group'); assert.deepEqual(g.steps, [{ goal: 10, now: 8000 }, { goal: 20, now: 7000 }]); assert.ok(g.stock >= 500 && g.perPerson === 20);
  assert.equal(dealBody('s', { ...d, left: 0 }, 'food', 'x'), null); assert.equal(dealBody('s', { ...d, goal: 3, way: 'visit' }, 'food', 'x'), null); assert.equal(dealBody('s', { ...d, now: 0 }, 'food', 'x'), null);
  assert.ok(onServer('a'.repeat(32)) && !onServer(d.id) && !onServer('kkb1-a'));
});
test('예약 자리: 한국 시각으로 맞추고 합계는 그대로', () => {
  const at = Date.parse('2027-01-05T15:00:00+09:00'), H = 3_600_000, D = 24 * H, b = { ...base, way: 'visit' as const, start: at };
  const stay: Book = { ...b, qty: 2, price: 160_000, title: '방', stay: { kind: 'stay', end: at + 2 * D - 4 * H, people: 3 } }, s = slotSpan(stay)!;
  assert.deepEqual(s, { unit: 'night', at: Date.parse('2027-01-05T00:00:00+09:00'), until: Date.parse('2027-01-07T00:00:00+09:00'), n: 2, qty: 1 });
  const o = slotted(orderBody(stay, 'sid'), s); assert.deepEqual([o.at, o.until, o.total, o.lines], [s.at, s.until, 160_000, [{ goods: '방', name: '방', price: 160_000, qty: 1 }]]);
  const eat = slotSpan({ ...b, start: at + 1_800_000, qty: 4, stay: { kind: 'food', end: at + 1_800_000, people: 4 } })!; assert.deepEqual([eat.unit, eat.at, eat.until, eat.qty], ['hour', at, at + H, 4]);
  assert.equal(slotSpan(base), null); assert.equal(slotSpan({ ...b, deal: 'x' }), null);
  const l = slotTimes('night', '2027-01-05', '2027-01-06').map((t, i) => ({ at: t, unit: 'night' as const, capacity: 3, left: 3 - i })); assert.equal(slotLeft(l, s), 2); assert.equal(slotLeft(l.slice(1), s), 0);
  assert.equal(slotTimes('hour', '2027-01-05', '2027-01-06', 11, 13).length, 4); assert.equal(slotTimes('day', '2027-01-06', '2027-01-05').length, 0); assert.equal(slotTimes('day', '', '').length, 0);
});
