// 화면 기준(docs/화면_기준_1228.md)에서 셈이 들어가는 부분
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

registerHooks({ load: (url, ctx, next) => { // 모양 파일은 비우고, Vite가 넣어 주는 설정은 빈 값으로
  if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
  const r = next(url, ctx); return url.includes('/src/') && r.source ? { ...r, source: `import.meta.env ??= {}; ${r.source}` } : r;
} });
const blank: object = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : blank), set: () => true, apply: () => blank });
for (const k of ['document', 'window', 'location', 'addEventListener', 'matchMedia', 'HTMLElement', 'Element']) if (!(k in globalThis)) Object.defineProperty(globalThis, k, { configurable: true, writable: true, value: blank }); // 화면은 그리지 않고 셈만 본다
const { BIZ_CATS, inBiz } = await import('../src/menu/biz-cats.ts'), { WAYS } = await import('../src/pages/perks-talk.ts'), { inTown } = await import('../src/ui/deal-tile.ts');
const { goingOf, pickupOf } = await import('../src/ui/order-block.ts'), { findSpots, shortSido } = await import('../src/ui/region-sheet.ts');
const { inSub } = await import('../src/talk/app/biz-find.ts'), { BIZ } = await import('../src/talk/app/biz.ts');

type Mine = Parameters<typeof goingOf>[0];
const NOW = Date.UTC(2026, 11, 28), order = (mine: object, state: string) => goingOf({ mine: { order: 'book', shopName: '가게', title: '상품', price: 1000, qty: 2, start: NOW + 3 * 86_400_000, ...mine }, state, at: NOW } as unknown as Mine, '#/x', NOW);

test('주문이 어디까지 왔는지: 종류와 단계', () => {
  assert.deepEqual([order({}, 'wait')?.kind, order({}, 'wait')?.step, order({}, 'yes')?.step, order({ start: NOW + 3600_000 }, 'yes')?.step, order({}, 'done')?.step], ['book', 0, 1, 2, 3]);
  assert.deepEqual([order({ dlv: {} }, 'cook')?.kind, order({ dlv: {} }, 'cook')?.step, order({ dlv: {} }, 'out')?.step], ['dlv', 1, 2]);
  assert.equal(order({ dlv: { post: true } }, 'yes')?.kind, 'post'); assert.equal(order({ way: 'pickup' }, 'yes')?.kind, 'pick'); assert.equal(order({}, 'yes')?.price, 1000); // 저장된 값이 이미 총액
  for (const s of ['no', 'gone', 'past']) assert.equal(order({}, s), null);
  assert.equal(order({ order: 'ask', q: true }, 'wait'), null); assert.equal(order({ order: 'ask' }, 'quoted')?.step, 2);
});

test('매장 픽업과 쇼핑몰 배송: 취소된 것은 빠진다', () => {
  const pick = (o: object) => pickupOf({ storeName: '매장', summary: '사과', total: 5000, ...o } as Parameters<typeof pickupOf>[0]);
  assert.deepEqual([pick({ status: 'ready' })?.kind, pick({ status: 'ready' })?.step, pick({ status: 'picked' })?.done], ['pick', 2, true]);
  assert.deepEqual([pick({ status: 'shipped', shipping: {} })?.kind, pick({ status: 'shipped', shipping: {} })?.step], ['post', 2]);
  assert.equal(pick({ status: 'canceled' }), null);
});

test('지역 찾기: 시도, 구, 동과 짧은 이름', () => {
  const R = JSON.parse(readFileSync(new URL('../public/places/regions.json', import.meta.url), 'utf8')) as Parameters<typeof findSpots>[0];
  assert.deepEqual(['서울특별시', '충청북도', '전북특별자치도', '경기도', '세종특별자치시'].map(shortSido), ['서울', '충북', '전북', '경기', '세종']);
  assert.ok(findSpots(R, '금천구').some((s) => s.name === '금천구' && s.wide === '서울'));
  assert.ok(findSpots(R, '서울 독산').every((s) => s.wide === '서울 금천구')); assert.ok(findSpots(R, '서울 독산').length);
  assert.deepEqual(findSpots(R, '  '), []); assert.equal(findSpots(R, '없는동네이름').length, 0);
  assert.equal(inTown('서울 금천구 독산동', '독산1동'), true); assert.equal(inTown('서울 금천구 가산동', '독산1동'), false); assert.equal(inTown('서울', ''), false);
});

test('업종: 이름과 주소가 겹치지 않고, 상세 업종이 있으면 그것으로 나눈다', () => {
  assert.equal(new Set(BIZ_CATS.map((b) => b.id)).size, BIZ_CATS.length);
  const [food, cafe] = ['food', 'cafe'].map((id) => BIZ_CATS.find((b) => b.id === id)!);
  assert.equal(inBiz(cafe!, { cat: 'food', biz: 'K02.01' }), true); assert.equal(inBiz(food!, { cat: 'food', biz: 'K02.01' }), false); assert.equal(inBiz(food!, { cat: 'food' }), true);
});

test('세부 업종: 등록한 업종 코드로 찾고, 다른 업종은 빠진다', () => {
  const s = (biz: string, name = '달빛식당', about = '정성껏 차려요', goods: { name: string }[] = []) => ({ biz, name, about, goods });
  assert.equal(inSub(BIZ, '한식', s('K01.0.0')), true); assert.equal(inSub(BIZ, '한식', s('K01.0')), true); assert.equal(inSub(BIZ, '한식', s('K01.2.0')), false);
  assert.equal(inSub(BIZ, '한정식', s('K01.0.1')), true); assert.equal(inSub(BIZ, '한정식', s('K01.0.5')), false);
  assert.equal(inSub(BIZ, '탕', s('K01.0.2')), true); assert.equal(inSub(BIZ, '탕', s('K01.2.1')), false); // 탕수육은 탕이 아니다
  assert.equal(inSub(BIZ, '치킨', s('', '달빛', '옛날 치킨 전문')), true); assert.equal(inSub(BIZ, '닭꼬치', s('', '달빛', '', [{ name: '숯불 닭꼬치' }])), true); assert.equal(inSub(BIZ, '한식', s('')), false);
});

test('적립 방법: 주소는 앱 안, 화면이 포인트 값을 적지 않는다', () => {
  const to = (n: string) => WAYS.flatMap((g) => g[2]).find((w) => w[1] === n)?.[4]; assert.deepEqual([to('상식 퀴즈 한 문제'), to('텃밭 수확')], ['#/trivia', '#/farm']);
  for (const [, , list] of WAYS) for (const w of list) { assert.match(w[4], /^#\//); assert.doesNotMatch(w[1] + w[2], /\d+\s*P\b/); }
});
