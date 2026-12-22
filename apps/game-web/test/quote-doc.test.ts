import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newNo, readDoc, statusOf, TEMPLATES, totals, type QuoteDoc } from '../src/talk/app/quote-doc.ts';

const doc = (x: Partial<QuoteDoc> = {}): QuoteDoc => ({ no: 'Q-261223-AB12', rev: 1, title: '이사', tpl: 'move', items: [{ name: '차량', qty: 1, unit: '대', price: 300000 }, { name: '인력', qty: 2, unit: '명', price: 150000 }], vat: 'excl', round: 1, off: 0, rush: 0, validDays: 14, pay: '', deliver: '', as: '', fields: [], supplier: { name: '가나 이사', ceo: '', bizNo: '', addr: '', tel: '' }, at: 1_000, ...x });
test('견적서 합계: 부가세 별도·포함, 면세, 할인·할증, 절사', () => {
  assert.deepEqual(totals(doc()), { supply: 600000, vat: 60000, free: 0, cut: 0, total: 660000 });
  assert.deepEqual(totals(doc({ vat: 'incl' })), { supply: 545455, vat: 54545, free: 0, cut: 0, total: 600000 });
  assert.equal(totals(doc({ items: [{ name: '쌀', qty: 1, unit: 'kg', price: 5000, free: true }] })).vat, 0);
  assert.equal(totals(doc({ off: 10, rush: 20 })).supply, 648000);
  const t = totals(doc({ items: [{ name: 'x', qty: 3, unit: '', price: 3333 }], round: 100 })); assert.equal(t.total % 100, 0); assert.equal(t.total + t.cut, 9999 + 999);
});
test('받은 견적서 읽기: 틀린 값은 버리고 합계 칸은 쓰지 않는다', () => {
  assert.ok(readDoc(doc())); assert.equal(readDoc({ ...doc(), total: 1 })?.items.length, 2);
  for (const bad of [{ no: 'x' }, { vat: 'maybe' }, { round: 3 }, { off: 95 }, { items: [{ name: '', qty: 1, unit: '', price: 1 }] }, { items: [{ name: 'a', qty: -1, unit: '', price: 1 }] }, { fields: [{ id: 'a', label: 'a', kind: 'html', value: '' }] }])
    assert.equal(readDoc({ ...doc(), ...bad }), null, JSON.stringify(bad));
  assert.equal(readDoc({ ...doc(), stamp: 'https://evil/x.png' })?.stamp, undefined);
});
test('견적서 번호·상태·기본 양식', () => {
  assert.match(newNo(Date.parse('2026-12-23T00:00:00Z')), /^Q-261223-[0-9A-Z]{4}$/);
  const d = doc(), ans = [{ sender: '@shop:x', no: d.no, rev: 1, act: 'ok' as const }, { sender: '@me:x', no: d.no, rev: 1, act: 'fix' as const }];
  assert.equal(statusOf(d, ans, '@shop:x', 2_000), 'fix'); assert.equal(statusOf(d, [], '@shop:x', 2_000), 'sent'); assert.equal(statusOf(d, [], '@shop:x', 1_000 + 15 * 86_400_000), 'expired');
  assert.equal(statusOf({ ...d, rev: 2 }, ans, '@shop:x', 2_000), 'sent');
  assert.deepEqual(Object.keys(TEMPLATES), ['clean', 'move', 'interior', 'print', 'supply', 'service', 'blank']);
});
