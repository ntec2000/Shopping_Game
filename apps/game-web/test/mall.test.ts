import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestCoupon, bizNoOk, cartTotals, checkProduct, chosung, cleanProduct, splitFacts, findProducts, matches, percentOff, pickupFrom, priceOf, putLine, roomFor, stockOf, unitPrice, variantKeys, type Product } from '../src/mall/product.ts';
import { blank, cleanBlock, cleanPage, draftPage, goHref, moveBlock, newBlock, KINDS, type Kind, type Template, TEMPLATES } from '../src/mall/blocks.ts';
const now = Date.parse('2026-12-21T10:00:00+09:00'); // 월요일
const make = (o: Partial<Product> = {}) => cleanProduct({ id: 'p1', shopId: 's1', name: '수제 딸기잼 300g', category: '식품', price: 12000, sale: 9000, photos: ['uploads/a.webp'], stock: 5, keywords: ['잼'], unit: { amount: 300, unit: 'g' }, page: [{ t: 'text', text: '달아요' }], status: 'open', ...o });
test('상품 검사', () => {
  assert.deepEqual(checkProduct(make()), []); assert.equal(checkProduct(make({ name: '최저가 딸기잼' })).length, 1); assert.equal(checkProduct(make({ name: '수제 맥주' })).length, 1); assert.equal(checkProduct(make({ photos: [] })).length, 1); assert.equal(checkProduct(make({ sale: 12000 })).length, 1); assert.equal(checkProduct(make({ stock: 0 })).length, 1);
  assert.equal(make({ photos: ['javascript:alert(1)', 'https://x.y/z.png', 'uploads/../a'] as string[] }).photos.length, 0);
});
test('옵션, 값, 타임딜', () => {
  const p = make({ options: [{ name: '크기', values: ['S', 'M', 'M'] }, { name: '색', values: ['빨강', '파랑'] }], variants: [{ key: 'S / 빨강', add: 1000, stock: 2 }, { key: '없는 것', add: 1, stock: 9 }] });
  assert.equal(variantKeys(p.options).length, 4); assert.equal(stockOf(p), 2); assert.equal(stockOf(p, 'M / 빨강'), 0); assert.equal(priceOf(p, now, 'S / 빨강'), 10000); assert.equal(percentOff(p, now), 25); assert.equal(unitPrice(p, now), '100g당 3,000원');
  const d = make({ deal: { price: 6000, from: now - 1, until: now + 1 } }); assert.equal(priceOf(d, now), 6000); assert.equal(priceOf(d, now + 1), 9000);
});
test('찾기: 초성, 여러 낱말, 거르기와 순서', () => {
  assert.equal(chosung('딸기'), 'ㄸㄱ'); const a = make(), b = make({ id: 'p2', name: '사과 주스', sale: 0, price: 5000, at: 9, keywords: [] }), c = make({ id: 'p3', status: 'draft' }), shops = new Map([['s1', { name: '달콤상점' }]]);
  assert.ok(matches(a, 'ㄸㄱ 300')); assert.ok(matches(a, '달콤', '달콤상점')); assert.ok(!matches(a, '사과'));
  const q = { q: '', category: '', min: 0, max: 0, stock: true, off: false, sort: 'low' as const };
  assert.deepEqual(findProducts([a, b, c], q, shops, now).map((x) => x.id), ['p2', 'p1']); assert.deepEqual(findProducts([a, b, c], { ...q, off: true }, shops, now).map((x) => x.id), ['p1']);
});
test('찾아가는 시각은 문 여는 시간 안에서', () => {
  const s = { open: 600, close: 1200, offDays: [2] }, at = (iso: string) => Date.parse(`${iso}:00+09:00`);
  assert.equal(pickupFrom(s, 60, now), at('2026-12-21T11:00')); assert.equal(pickupFrom(s, 60, at('2026-12-21T19:30')), at('2026-12-23T10:30'), '화요일은 쉰다'); assert.equal(pickupFrom({ ...s, offDays: [0, 1, 2, 3, 4, 5, 6] }, 60, now), null);
});
test('이미 담은 것까지 합쳐 남은 수량만큼만 담는다', () => {
  const p = make(), at = (qty: number) => roomFor(qty ? [{ id: 'p1', key: '', qty }] : [], p); assert.deepEqual([at(0), at(3), at(5), at(7)], [{ had: 0, room: 5 }, { had: 3, room: 2 }, { had: 5, room: 0 }, { had: 7, room: 0 }]);
  const v = make({ options: [{ name: '크기', values: ['S', 'M'] }], variants: [{ key: 'S', add: 0, stock: 2 }, { key: 'M', add: 0, stock: 4 }] }), cart = [{ id: 'p1', key: 'S', qty: 2 }]; assert.equal(roomFor(cart, v, 'S').room, 0); assert.equal(roomFor(cart, v, 'M').room, 4, '옵션마다 따로 센다');
  assert.equal(roomFor([], make({ stock: 500 })).room, 99);
});
test('장바구니와 할인권', () => {
  const p = make(), map = new Map([[p.id, p]]); let cart = putLine([], { id: 'p1', key: '', qty: 2 }); cart = putLine(cart, { id: 'p1', key: '', qty: 1 }); assert.equal(cart[0]!.qty, 3);
  const t = cartTotals(cart, map, now); assert.deepEqual([t.list, t.total, t.saved, t.rows[0]!.ok], [36000, 27000, 9000, true]); assert.equal(cartTotals(putLine(cart, { id: 'p1', key: '', qty: 6 }, true), map, now).rows[0]!.ok, false); assert.equal(putLine(cart, { id: 'p1', key: '', qty: 0 }, true).length, 0);
  const c = (id: string, o: object) => ({ id, title: id, off: 0, pct: 0, max: 0, min: 0, until: now + 1, ...o });
  assert.equal(bestCoupon([c('a', { off: 2000 }), c('b', { pct: 10, max: 2500 }), c('late', { off: 9000, until: now }), c('min', { off: 9000, min: 30000 })], 27000, now)!.c.id, 'b');
  assert.ok(bizNoOk('124-81-00998')); assert.ok(!bizNoOk('124-81-00997'));
});
test('상세 페이지 블록', () => {
  for (const k of Object.keys(KINDS) as Kind[]) assert.equal(newBlock(k).t, k); assert.equal(cleanPage([{ t: 'script' }, null, { t: 'photo', src: 'https://evil/x.png' }]).length, 1);
  assert.deepEqual(cleanBlock({ t: 'video', url: 'javascript:alert(1)' }), { t: 'video', url: '', title: '' }); assert.ok(blank(newBlock('faq')));
  assert.deepEqual(moveBlock([{ t: 'line' }, { t: 'gap', h: 'm' }], 0, 1).map((b) => b.t), ['gap', 'line']);
  for (const t of Object.keys(TEMPLATES) as Template[]) assert.ok(draftPage(t, { name: '잼', category: '식품', photos: ['uploads/a.webp', 'uploads/b.webp'], options: [], points: ['달아요'] }).length > 5);
});
test('바로 가기 카드: 우리 화면으로만, 번호가 이상하면 손님에게 안 보임', () => {
  const go = (to: string, id = '') => { const b = cleanBlock({ t: 'go', to, id }); assert.ok(b?.t === 'go'); return [goHref(b), blank(b)]; };
  assert.deepEqual([go('live', 'javascript:x'), go('evil'), go('item', 'https://kkakkaba.com/reward/#/mall/i/p-12?x=1'), go('shop', 's1')], [['#/live', false], ['#/live', false], ['#/mall/i/p-12', false], ['#/mall?shop=s1', false]]);
  assert.deepEqual([go('item', 'javascript:alert(1)'), go('club', '<b>'), go('item')], [['#/mall/i/', true], ['#/club/', true], ['#/mall/i/', true]]);
  assert.deepEqual([go('club', 'https://kkakkabatalk.com/#/club/!abc%3Akkakkabatalk.com'), go('club', '!AbC-12_x')], [['#/club/!abc%3Akkakkabatalk.com', false], ['#/club/!AbC-12_x', false]]);
});
test('상품 정보 칸에 쓴 설명 글은 버려지지 않는다', () => {
  assert.deepEqual(splitFacts('원산지: 국산\n바삭한 호두과자예요\n용량：10개\n매일 10:30에 구워요\nhttps://example.com'), { facts: [['원산지', '국산'], ['용량', '10개']], rest: '바삭한 호두과자예요\n매일 10:30에 구워요\nhttps://example.com' });
  assert.deepEqual(splitFacts(''), { facts: [], rest: '' });
});
test('꾸민 글·할인 블록은 허용된 모양만 남긴다', () => {
  const r = cleanBlock({ t: 'rich', paragraphs: [{ runs: [{ text: '세일', color: 'red', b: true, link: 'javascript:alert(1)' }] }] });
  assert.equal(r?.t, 'rich'); const run = (r as unknown as { paragraphs: { runs: Record<string, unknown>[] }[] }).paragraphs[0]!.runs[0]!;
  assert.equal(run.text, '세일'); assert.equal(run.color, undefined); assert.equal(run.link, undefined);
  assert.equal(blank(cleanBlock({ t: 'rich', paragraphs: 'x' })!), true);
  assert.equal((cleanBlock({ t: 'discount', text: 'a'.repeat(300) }) as { text: string }).text.length, 200);
});

test('많이 사면 한 개에 덜: 서버 MallRules::price와 같은 셈', () => {
  const p = cleanProduct({ id: 'b1', name: '잼', price: 5000, sale: 0, stock: 50, status: 'open', variants: [], bulk: [{ from: 3, off: 500 }, { from: 10, off: 900 }] });
  const t = (qty: number) => cartTotals([{ id: 'b1', key: '', qty }], new Map([['b1', p]]), 0).total;
  assert.equal(t(2), 10000); assert.equal(t(3), 13500); assert.equal(t(10), 41000);
  assert.equal(cleanProduct({ ...p, bulk: [{ from: 1, off: 5 }] }).bulk?.length, 0);
});

test('묶어 둔 수는 팔 수 있는 재고에서 뺀다, 장소 값 거르기', () => {
  const p = cleanProduct({ id: 'h1', name: '컵', price: 3000, stock: 3, hold: 1, status: 'open', variants: [], places: [{ name: ' 매장 ', qty: 1 }, { name: '', qty: 2 }, { name: '창고', qty: -1 }] });
  assert.equal(stockOf(p), 2); assert.deepEqual(p.places, [{ name: '매장', qty: 1 }]);
  assert.equal(cartTotals([{ id: 'h1', key: '', qty: 3 }], new Map([['h1', p]]), 0).rows[0]!.ok, false);
});

test('20% 할인이 19%로 보이지 않는다', () => { const p = cleanProduct({ id: 'a', name: '가', price: 4500, sale: 3600, stock: 1 }); assert.equal(percentOff(p, 0), 20); });
test('굿즈: 확인 항목, 못 파는 것, 신고 사유가 서버와 같다', async () => {
  const goods = (o: object = {}) => cleanProduct({ ...make(), name: '시험 앨범', category: '굿즈', categoryPath: ['굿즈', '앨범'], goods: { ok: true, used: true, proof: '영수증 있음' }, ...o });
  assert.deepEqual(checkProduct(goods()), checkProduct(make())); assert.deepEqual(goods().goods, { ok: true, used: true, proof: '영수증 있음' }); assert.equal(make().goods, undefined);
  for (const bad of [{ goods: { ok: 'true' } }, { categoryPath: ['굿즈'] }, { name: '콘서트 티켓' }, { keywords: ['랜덤 박스'] }, { goods: { ok: true, proof: '응모권 포함' } }]) assert.equal(checkProduct(goods(bad)).length, checkProduct(make()).length + 1, JSON.stringify(bad));
  assert.equal(checkProduct(goods({ name: '짭짤한 인형' })).length, checkProduct(make()).length);
});
