import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { deferred, flush } from './fake-dom.ts';

// CSS와 앱 부팅 없이 실제 페이지 함수를 실행한다. 통신·DOM만 시험용으로 바꾼다.
const source = ts.createSourceFile('mall.ts', readFileSync(new URL('../src/pages/mall.ts', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
const fn = source.statements.find((n) => ts.isFunctionDeclaration(n) && n.name?.text === 'mallCartPage')!;
const js = ts.transpile(fn.getText(source).replace(/^export /, ''), { target: ts.ScriptTarget.ES2022 });
const front = { products: [], shops: [], coupons: [] };
function mount(call: () => Promise<unknown>) {
  const paints: unknown[][] = [], retries: (() => void)[] = [];
  const page = runInNewContext(`${js}; mallCartPage()`, {
    h: (tag: string) => ({ tag }), set: (_: unknown, ...children: unknown[]) => paints.push(children),
    mall: { front: call }, loading: () => 'loading', isOff: () => false,
    retryView: (f: () => void) => { retries.push(f); return 'retry'; },
    readCart: () => [], empty: () => 'empty', clearTimeout,
  });
  return { page, paints, retries };
}
test('장바구니를 떠난 뒤 도착한 성공·실패 응답은 화면을 바꾸지 않는다', async () => {
  for (const reject of [false, true]) {
    const wait = deferred<unknown>(), m = mount(() => wait.promise);
    m.page.dispose?.(); if (reject) wait.reject(new Error('offline')); else wait.resolve(front);
    await flush(); assert.deepEqual(m.paints, [['loading']]);
  }
});
test('장바구니 재시도 응답 순서가 뒤집혀도 최신 성공을 옛 오류로 덮지 않는다', async () => {
  const first = deferred<unknown>(), old = deferred<unknown>(), fresh = deferred<unknown>(), calls = [first, old, fresh]; let n = 0;
  const m = mount(() => calls[n++]!.promise);
  first.reject(new Error('offline')); await flush();
  m.retries[0]!(); m.retries[0]!(); fresh.resolve(front); await flush();
  assert.equal(m.paints.at(-1)?.[0], 'empty');
  old.reject(new Error('late error')); await flush();
  assert.equal(m.paints.at(-1)?.[0], 'empty'); assert.equal(m.retries.length, 1);
});

test('주문 대기 중 수량 변경과 중복 주문을 막고, 떠난 뒤 주문 응답은 이동시키지 않는다', async () => {
  const wait = deferred<void>(), handlers: (() => Promise<void>)[] = [], nodes: { attrs: Record<string, unknown>; value: string; inert?: boolean }[] = [];
  const timers = new Map<number, () => void>(); let orders = 0, saved = 0;
  const p = { id: 'p', shopId: 's', name: 'item', photos: [] }, line = { id: 'p', key: '', qty: 1 };
  const page = runInNewContext(`${js}; mallCartPage()`, {
    h: (_: string, attrs: Record<string, unknown> = {}) => { const n = { attrs, value: String(attrs.value ?? ''), selectedOptions: [{ disabled: false }] }; nodes.push(n); return n; }, set: () => {},
    mall: { front: async () => ({ products: [p], shops: [{ id: 's', name: 'shop', coupons: [] }], coupons: [] }), order: () => { orders++; return wait.promise; } },
    loading: () => '', readCart: () => [line], saveCart: () => saved++,
    cartTotals: () => ({ rows: [{ ...line, p, ok: true, stock: 10, sum: 1 }], total: 1, list: 1, saved: 0 }),
    pickupFrom: () => Date.now() + 60000, kstInput: () => '2026-12-26T12:00', featureOn: () => false, placeOf: () => null,
    bestCoupon: () => null, slideBtn: (_: string, run: () => Promise<void>) => { handlers.push(run); return {}; }, findAddress: () => ({}),
    fmtWon: String, raw: String, tr: String, btn: () => ({}), swipeAway: () => {}, toast: () => {}, celebrate: () => {},
    setTimeout: (f: () => void) => { timers.set(1, f); return 1; }, clearTimeout: (id: number) => timers.delete(id),
  });
  await flush(); assert.equal(handlers.length, 1);
  const pending = handlers[0]!(); await handlers[0]!();
  assert.equal(orders, 1); assert.equal(nodes[0]!.inert, true);
  const minus = nodes.find((n) => n.attrs.class === 'od-q')!; (minus.attrs.onclick as () => void)(); assert.equal(saved, 0);
  page.dispose(); wait.resolve(); await pending;
  assert.equal(saved, 1); assert.equal(timers.size, 0);
});
