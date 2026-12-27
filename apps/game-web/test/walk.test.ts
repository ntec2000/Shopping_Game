import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { walkBox } from '../src/health/walk.ts';
import { fakeDocument, flush, globals, type FakeElement } from './fake-dom.ts';

/** 앱의 걸음 센서를 흉내 낸다. asks에 쌓인 물음에 answer로 답한다 */
function setup(t: TestContext) {
  const asks: number[] = [], app = { onmessage: null as ((e: { data: string }) => void) | null, postMessage: (x: string) => { asks.push((JSON.parse(x) as { id: number }).id); } };
  const win = Object.assign(new EventTarget(), { KkbApp: app, setInterval: (f: () => void, ms: number) => setInterval(f, ms), setTimeout: () => 0 });
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  globals(t, { document: Object.assign(fakeDocument(), { querySelector: () => null, getElementById: () => null, body: fakeDocument().createElement('body'), documentElement: { lang: 'ko' } }), window: win, addEventListener: () => {}, removeEventListener: () => {} });
  const saved: [number, number][] = [], box = walkBox((n, min) => { saved.push([n, min]); }, () => { saved.push([-1, -1]); });
  const btn = (box.el as unknown as FakeElement).children[1] as FakeElement;
  const answer = async (steps: number) => { app.onmessage!({ data: JSON.stringify({ id: asks.shift(), steps }) }); await flush(); };
  return { asks, saved, box, answer, press: async () => { btn.dispatchEvent(new Event('click')); await flush(); } };
}

test('걷기를 끝내면 앱의 마지막 걸음 수를 받은 뒤 한 번만 적는다', async (t) => {
  const w = setup(t);
  await w.press(); await w.answer(100);
  t.mock.timers.setTime(120_000);
  await w.press(); assert.deepEqual(w.saved, []);
  await w.press(); assert.equal(w.asks.length, 1); // 기다리는 동안 다시 눌러도 새로 시작하지 않는다
  await w.answer(300); assert.deepEqual(w.saved, [[200, 2]]);
  t.mock.timers.tick(5000); await flush(); assert.equal(w.saved.length, 1);
});
test('앱이 답하지 않거나 화면을 떠나도 걷기 기록은 남는다', async (t) => {
  const w = setup(t);
  await w.press(); await w.answer(100);
  t.mock.timers.setTime(120_000);
  w.box.stop(); await flush(); assert.deepEqual(w.saved, []);
  t.mock.timers.tick(3500); await flush(); assert.deepEqual(w.saved, [[0, 2]]);
});
