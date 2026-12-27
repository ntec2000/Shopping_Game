import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mediaGate } from '../src/ui/media-gate.ts';

const fake = () => { let on = 1; return { s: { getTracks: () => [{ stop: () => { on = 0; } }] } as unknown as MediaStream, on: () => on }; };
const later = <T>(v: T) => { let done!: (x: T) => void; const p = new Promise<T>((r) => { done = r; }); return { p, go: () => done(v) }; };

test('허락을 기다리는 사이 창을 닫으면 받은 스트림을 끈다', async () => {
  const g = mediaGate(), f = fake(), w = later(f.s); const r = g.open(() => w.p); g.cancel(); w.go();
  assert.equal(await r, null); assert.equal(f.on(), 0);
});
test('두 번 빨리 누르면 앞의 스트림은 끄고 뒤의 것만 쓴다', async () => {
  const g = mediaGate(), a = fake(), b = fake(), wa = later(a.s), wb = later(b.s);
  const ra = g.open(() => wa.p), rb = g.open(() => wb.p); wa.go(); wb.go();
  assert.equal(await ra, null); assert.equal(a.on(), 0); assert.equal(await rb, b.s); assert.equal(b.on(), 1);
});
test('무효가 된 요청의 거절은 조용히 null, 지금 요청의 거절은 그대로 알린다', async () => {
  const g = mediaGate(); const r = g.open(() => Promise.reject(new Error('no'))); 
  await assert.rejects(r); const r2 = g.open(() => new Promise((_, no) => setTimeout(() => no(new Error('no')), 5))); g.cancel(); assert.equal(await r2, null);
});
