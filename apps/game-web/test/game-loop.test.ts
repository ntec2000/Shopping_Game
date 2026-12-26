import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loop, type GameCtx } from '../src/games/kit.ts';

test('숨은 화면·반복된 보임 이벤트에도 게임 루프는 하나이고 종료 중 재예약하지 않는다', (t) => {
  const doc = new EventTarget() as EventTarget & { hidden: boolean }; doc.hidden = true;
  const jobs = new Map<number, FrameRequestCallback>(); let seq = 0, stop = () => {}, frames = 0;
  const old = Object.getOwnPropertyDescriptors(globalThis);
  for (const [key, value] of Object.entries({ document: doc, requestAnimationFrame: (f: FrameRequestCallback) => { jobs.set(++seq, f); return seq; }, cancelAnimationFrame: (id: number) => jobs.delete(id) })) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    t.after(() => { if (old[key]) Object.defineProperty(globalThis, key, old[key]!); else Reflect.deleteProperty(globalThis, key); });
  }
  loop({ onDispose: (f) => { stop = f; } } as GameCtx, () => { frames++; stop(); });
  assert.equal(jobs.size, 0);
  doc.hidden = false; doc.dispatchEvent(new Event('visibilitychange')); doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(jobs.size, 1);
  const [id, frame] = [...jobs][0]!; jobs.delete(id); frame(100);
  assert.equal(frames, 1); assert.equal(jobs.size, 0);
  doc.dispatchEvent(new Event('visibilitychange')); assert.equal(jobs.size, 0);
});
