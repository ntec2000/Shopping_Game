import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askWrong, sortQuotes, type Deals } from '../src/market/deal.ts';
import { dealMock } from '../src/api/deal-mock.ts';

test('가격 제안과 견적: 거절, 수락, 끝난 뒤 막기, 견적 고르기', () => {
  const box = new Map<string, string>(); (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); } };
  const T = 1_800_000_000_000, call = (m: string, p: string, b = {}, t = T) => dealMock(m, p, b, t), code = (c: string) => (e: unknown) => (e as { code: string }).code === c, cake = (d: Deals) => d.deals.find((x) => x.id === 'cake')!;
  assert.equal(JSON.stringify(call('GET', '/v1/deals')).includes('24000'), false, '매장 최저가는 화면에 보내지 않는다');
  for (const amount of [NaN, 100, 29_000, 25_000.5, -1]) assert.throws(() => call('POST', '/v1/deals/item/cake/offer', { amount }), code('BAD_OFFER'));
  assert.deepEqual([cake(call('POST', '/v1/deals/item/cake/offer', { amount: 20_000 })).got, cake(call('POST', '/v1/deals/item/cake/offer', { amount: 25_000 })).got], [null, 25_000]);
  assert.throws(() => call('POST', '/v1/deals/item/cake/buy'), code('CLOSED')); assert.equal(call('POST', '/v1/deals/item/hair/buy').deals[1]!.got, 25_000);
  assert.throws(() => call('POST', '/v1/deals/item/bike/buy', {}, T + 49 * 3_600_000), code('CLOSED'));
  assert.ok(askWrong('a', 5000, 0)); assert.ok(askWrong('도시락', 10, 0)); assert.ok(askWrong('도시락', 5000, 3)); assert.equal(askWrong('도시락', 5000, 2), null);
  call('POST', '/v1/deals/ask', { what: '도시락 10개', budget: 100_000 }); const a = call('GET', '/v1/deals').asks[0]!;
  assert.deepEqual(sortQuotes(a).map((q) => q.price), [82_000, 95_000, 110_000]); assert.throws(() => call('POST', `/v1/deals/ask/${a.id}/pick`, { quote: 'x' }), code('CLOSED'));
  call('POST', `/v1/deals/ask/${a.id}/pick`, { quote: 'q1' }); assert.throws(() => call('POST', `/v1/deals/ask/${a.id}/pick`, { quote: 'q0' }), code('CLOSED'));
});
