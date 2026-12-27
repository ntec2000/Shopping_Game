import { test } from 'node:test';
import assert from 'node:assert/strict';
import { levelTool, loupeTool, noiseTool, qrTool } from '../src/tools/sense.ts';
import { deferred, fakeDocument, FakeElement, flush, globals } from './fake-dom.ts';

const stream = () => { let stopped = 0; const track = { stop: () => stopped++ }; return { media: { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream, stopped: () => stopped }; };
const click = (el: unknown) => (el as FakeElement).dispatchEvent(new Event('click'));

test('돋보기 연속 요청은 최신 카메라만 남기고 이전 스트림을 끈다', async (t) => {
  const a = deferred<MediaStream>(), b = deferred<MediaStream>(), x = stream(), y = stream(), stops: (() => void)[] = [];
  let calls = 0;
  globals(t, { document: fakeDocument(), navigator: { mediaDevices: { getUserMedia: () => ++calls === 1 ? a.promise : b.promise } } });
  const [box, bar] = loupeTool((f) => stops.push(f)) as unknown as FakeElement[];
  click(bar!.children[0]); click(bar!.children[1]); b.resolve(y.media); await flush(); a.resolve(x.media); await flush();
  assert.equal(x.stopped(), 1); assert.equal((box!.children[0] as FakeElement).srcObject, y.media);
  stops.forEach((f) => f()); assert.equal(y.stopped(), 1);
});
test('QR 허락 대기 중 나가면 늦게 카메라와 검사 타이머를 켜지 않는다', async (t) => {
  const wait = deferred<MediaStream>(), x = stream(), stops: (() => void)[] = []; let timers = 0;
  globals(t, { document: fakeDocument(), navigator: { mediaDevices: { getUserMedia: () => wait.promise } }, window: { BarcodeDetector: class {}, setInterval: () => ++timers } });
  const rows = qrTool((f) => stops.push(f), () => new FakeElement('div') as unknown as HTMLElement) as unknown as FakeElement[];
  click(rows[3]!.children[0]); stops.forEach((f) => f()); wait.resolve(x.media); await flush();
  assert.equal(x.stopped(), 1); assert.equal(timers, 0);
});
test('소음 측정 중복 누름과 허락 후 나가기를 막는다', async (t) => {
  const wait = deferred<MediaStream>(), x = stream(), stops: (() => void)[] = []; let calls = 0, contexts = 0;
  globals(t, { document: fakeDocument(), navigator: { mediaDevices: { getUserMedia: () => { calls++; return wait.promise; } } }, AudioContext: class { constructor() { contexts++; } } });
  const rows = noiseTool((f) => stops.push(f)) as unknown as FakeElement[];
  click(rows[3]!.children[0]); click(rows[3]!.children[0]); assert.equal(calls, 1);
  stops.forEach((f) => f()); wait.resolve(x.media); await flush();
  assert.equal(x.stopped(), 1); assert.equal(contexts, 0);
});
test('소리 장치 재개 대기 중 나가면 마이크·장치를 끄고 타이머를 만들지 않는다', async (t) => {
  const wait = deferred<void>(), x = stream(), stops: (() => void)[] = []; let closed = 0, timers = 0;
  globals(t, { document: fakeDocument(), navigator: { mediaDevices: { getUserMedia: async () => x.media } }, AudioContext: class { resume() { return wait.promise; } close() { closed++; return Promise.resolve(); } }, setInterval: () => ++timers });
  const rows = noiseTool((f) => stops.push(f)) as unknown as FakeElement[];
  click(rows[3]!.children[0]); await flush(); stops.forEach((f) => f()); wait.resolve(); await flush();
  assert.equal(x.stopped(), 1); assert.equal(closed, 1); assert.equal(timers, 0);
});
test('센서 허락 대기 중 중복 요청·화면 이탈은 이벤트와 타이머를 남기지 않는다', async (t) => {
  const wait = deferred<string>(), stops: (() => void)[] = []; let requests = 0, listeners = 0, timers = 0;
  globals(t, { document: fakeDocument(), window: { DeviceOrientationEvent: { requestPermission: () => { requests++; return wait.promise; } } }, addEventListener: () => listeners++, removeEventListener: () => {}, setTimeout: () => ++timers });
  const rows = levelTool((f) => stops.push(f)) as unknown as FakeElement[];
  click(rows[1]!.children[0]); click(rows[1]!.children[0]); stops.forEach((f) => f()); wait.resolve('granted'); await flush();
  assert.equal(requests, 1); assert.equal(listeners, 0); assert.equal(timers, 0);
});
