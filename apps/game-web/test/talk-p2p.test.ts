import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BLOCK, memorySink, readFileInfo, readSig, receiveBlob, RTC, rtcConfig, safeName, sendBlob, type Channel, type FileInfo } from '../src/talk/p2p/index.ts';

type Fake = Channel & { peer?: Fake };
/** 서로 이어진 가짜 데이터 채널 두 개. tamper로 중간에서 바꾸거나(null이면 버림) cut으로 끊는다 */
function pair(tamper: (d: string | ArrayBuffer, n: number) => string | ArrayBuffer | null = (d) => d) {
  let n = 0;
  const mk = (): Fake => ({ bufferedAmount: 0, onmessage: null, onclose: null, close() { const p = this.peer; this.onclose?.(); p?.onclose?.(); }, send(d) { const t = tamper(d, n++); if (t !== null) setTimeout(() => this.peer!.onmessage?.(t), 0); } });
  const a = mk(), b = mk(); a.peer = b; b.peer = a; return [a, b] as const;
}
const bytes = (n: number) => { const u = new Uint8Array(n); for (let i = 0; i < n; i++) u[i] = (i * 31 + 7) & 255; return u; };
const info = (size: number): FileInfo => ({ id: 'abcdefgh12', name: 'a.bin', size, mime: 'application/octet-stream' });
const same = async (b: Blob, d: Uint8Array) => assert.equal(Buffer.compare(Buffer.from(await b.arrayBuffer()), Buffer.from(d)), 0);

test('큰 파일을 묶음으로 나눠 보내고 그대로 받는다', async () => {
  const [a, b] = pair(), d = bytes(BLOCK * 2 + 12345); let sent = 0, got = 0;
  const [blob] = await Promise.all([receiveBlob(b, info(d.length), memorySink(), (n) => { got = n; }), sendBlob(a, new Blob([d]), (n) => { sent = n; })]);
  await same(blob, d); assert.equal(sent, d.length); assert.equal(got, d.length);
});
test('끊긴 뒤 다시 받으면 받은 자리부터 이어진다', async () => {
  const d = bytes(BLOCK * 3), sink = memorySink(), [a, b] = pair();
  const first = receiveBlob(b, info(d.length), sink, () => { if (sink.blocks === 1) b.close(); }), send = sendBlob(a, new Blob([d]));
  await Promise.all([assert.rejects(first, /P2P_CLOSED/), assert.rejects(send, /P2P_CLOSED/)]);
  const kept = sink.blocks; assert.ok(kept >= 1 && kept < 3);
  const starts: string[] = [], [c, e] = pair((x) => { if (typeof x === 'string' && x.includes('"go"')) starts.push(x); return x; });
  const [blob] = await Promise.all([receiveBlob(e, info(d.length), sink), sendBlob(c, new Blob([d]))]);
  await same(blob, d); assert.deepEqual(starts, [`{"t":"go","from":${kept}}`]);
});
test('내용이 바뀌거나 약속보다 많이 오면 받지 않는다', async () => {
  const d = bytes(1000), [a, b] = pair((x) => { if (typeof x === 'string') return x; const u = new Uint8Array(x.slice(0)); u[10]! ^= 1; return u.buffer; });
  const s = sendBlob(a, new Blob([d]), undefined, 60).catch(() => 'stopped');
  await assert.rejects(receiveBlob(b, info(1000), memorySink()), /P2P_BROKEN/); assert.equal(await s, 'stopped');
  const [x, y] = pair(); const s2 = sendBlob(x, new Blob([d]), undefined, 60).catch(() => 'stopped');
  await assert.rejects(receiveBlob(y, info(500), memorySink()), /P2P_BROKEN/); await s2;
});
test('답이 없으면 기다리다 멈춘다', async () => {
  const [a, b] = pair(() => null);
  await assert.rejects(sendBlob(a, new Blob(['x']), undefined, 30), /P2P_TIMEOUT/); await assert.rejects(receiveBlob(b, info(1), memorySink(), undefined, 30), /P2P_TIMEOUT/);
});
test('파일 안내와 이름 검사', () => {
  assert.equal(readFileInfo({ id: 'abcdefgh12', name: '../../a\u202Egpj.exe', size: 5, mime: '<script>' })?.name, '_.._a_gpj.exe');
  assert.equal(readFileInfo({ id: 'abcdefgh12', name: 'a', size: 5, mime: '<script>' })?.mime, 'application/octet-stream');
  for (const bad of [{ size: 0 }, { size: 3e12 }, { size: 1.5 }, { id: '../x' }, { name: 1 }]) assert.equal(readFileInfo({ id: 'abcdefgh12', name: 'a', size: 5, ...bad }), null);
  assert.equal(safeName(''), '파일');
});
test('신호는 같은 방에 들어와 있는 사람 것만, 크기와 시각을 확인하고 받는다', () => {
  const at = 1_000_000, joined = (r: string, u: string) => r === '!r:t' && ['@j:t', '@k:t'].includes(u);
  const ev = (content: object, sender = '@j:t') => ({ type: RTC, sender, content: { k: 'offer', room: '!r:t', id: 'call12345', dev: 'device111', to: 'device222', sdp: 'v=0', ...content } });
  assert.equal(readSig(ev({}), joined, at)?.from, '@j:t');
  assert.equal(readSig(ev({}, '@evil:t'), joined, at), null);
  for (const bad of [{ room: '!x:t' }, { sdp: 'x'.repeat(50_000) }, { to: undefined }, { k: 'steal' }, { dev: 'a b' }]) assert.equal(readSig(ev(bad), joined, at), null);
  const ring = { k: 'ring', to: undefined, sdp: undefined, at, people: ['@k:t', '@evil:t'] };
  assert.deepEqual(readSig(ev(ring), joined, at)?.people, ['@k:t']);
  assert.equal(readSig(ev(ring), joined, at + 200_000), null, '지난 전화는 울리지 않는다');
});
test('중계가 없는데 주소를 숨겨야 하면 연결하지 않는다', () => {
  assert.throws(() => rtcConfig(null, true), /NO_TURN/);
  const t = { username: 'u', password: 'p', uris: ['turn:a:3478', 'http://x'] };
  assert.deepEqual(rtcConfig(t, true), { iceServers: [{ urls: ['turn:a:3478'], username: 'u', credential: 'p' }], iceTransportPolicy: 'relay' });
});
