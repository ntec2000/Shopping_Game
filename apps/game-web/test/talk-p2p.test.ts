import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseRoute, P2P_DEFAULTS, sendFile, receiveFiles, parseCtrl, safeName, packChunk, Assembler, sha256Hex, CHUNK, chunkCount, acceptSignal, toDevice, SIG, type Channel, type Received } from '../src/talk/p2p/index.ts';

/** 서로 이어진 가짜 데이터 채널 두 개 (비동기 전달, tamper로 중간에서 바꾸기) */
function pair(tamper?: (d: string | ArrayBuffer) => string | ArrayBuffer | null) {
  const mk = (): Channel & { peer?: Channel } => ({ bufferedAmount: 0, onmessage: null, close() {}, send(d) { const t = tamper ? tamper(d) : d; if (t !== null) setTimeout(() => this.peer!.onmessage?.(t), 0); } });
  const a = mk(), b = mk(); a.peer = b; b.peer = a;
  return [a, b] as const;
}
const bytes = (n: number) => { const u = new Uint8Array(n); for (let i = 0; i < n; i++) u[i] = (i * 31 + 7) & 255; return u; };
const base = { size: 1000, members: 2, peerOnline: true, preferP2P: true, serverMax: P2P_DEFAULTS.serverMax, p2pMax: P2P_DEFAULTS.p2pMax };

test('길 고르기: 1:1·접속 중이면 P2P(실패 시 서버), 아니면 서버', () => {
  assert.deepEqual(chooseRoute(base), { route: 'p2p', fallback: 'server', reason: '' });
  assert.equal(chooseRoute({ ...base, peerOnline: false }).route, 'server');
  assert.equal(chooseRoute({ ...base, members: 3 }).route, 'server');
  assert.equal(chooseRoute({ ...base, preferP2P: false }).route, 'server');
  const big = chooseRoute({ ...base, size: 500 * 1048576 });
  assert.equal(big.route, 'p2p'); assert.equal(big.fallback, null);
  assert.equal(chooseRoute({ ...base, size: 500 * 1048576, peerOnline: false }).route, null);
  assert.equal(chooseRoute({ ...base, size: 500 * 1048576, members: 4 }).route, null);
  assert.equal(chooseRoute({ ...base, size: 3e9 }).route, null);
});

test('조각 나누기·조립·SHA-256', async () => {
  const d = bytes(CHUNK * 2 + 123);
  const meta = { t: 'meta' as const, id: 'abcdefgh12', name: 'a', mime: 'image/jpeg', size: d.length, sha256: await sha256Hex(d), chunks: chunkCount(d.length) };
  const a = new Assembler(meta);
  for (const i of [2, 0, 1, 1]) assert.equal(a.add(packChunk(d, i)), true); // 순서 섞이고 중복돼도
  assert.equal(await a.verify(), true);
  assert.equal(a.add(packChunk(bytes(10), 0)), false, '길이가 다른 조각');
  assert.equal(new Assembler(meta).add(packChunk(d, 5)), false, '없는 번호');
  assert.equal(chunkCount(0), 1);
});

test('제어 메시지 검사', () => {
  assert.equal(parseCtrl('{"t":"meta","id":"abcdefgh12","name":"x","mime":"image/png","size":10,"sha256":"' + 'a'.repeat(64) + '","chunks":1}', 5), null, '크기 상한');
  assert.equal(parseCtrl('{"t":"meta","id":"abcdefgh12","name":"x","mime":"image/png","size":10,"sha256":"' + 'a'.repeat(64) + '","chunks":9}', 100), null, '조각 수 거짓');
  assert.equal(parseCtrl('{"t":"meta","id":"abcdefgh12","name":"x","mime":"<script>","size":1,"sha256":"' + 'a'.repeat(64) + '","chunks":1}', 100), null, 'MIME 형식');
  assert.equal(parseCtrl('{"t":"ok","id":"../x"}', 100), null);
  assert.equal(parseCtrl('not json', 100), null);
  assert.equal(safeName('../../etc/passwd'), '_.._etc_passwd');
  assert.equal(safeName('\u0000'), '_');
  assert.equal(safeName(''), '파일');
});

test('P2P로 보내고 받기', async () => {
  const [a, b] = pair();
  const got: Received[] = [];
  receiveFiles(b, 10_000_000, () => true, (f) => got.push(f));
  const data = bytes(CHUNK * 3 + 5);
  let last = 0;
  await sendFile(a, { name: '사진.jpg', mime: 'image/jpeg', data }, { onProgress: (s) => { last = s; } });
  assert.equal(got.length, 1);
  assert.deepEqual(got[0].data, data);
  assert.equal(got[0].name, '사진.jpg');
  assert.equal(last, data.length);
});

test('받는 쪽이 거절하면 보내기를 멈추고 실패', async () => {
  const [a, b] = pair();
  let sentChunks = 0;
  const orig = a.send.bind(a);
  a.send = (d) => { if (typeof d !== 'string') sentChunks++; orig(d); };
  receiveFiles(b, 10_000_000, () => false, () => assert.fail('받으면 안 됨'));
  await assert.rejects(sendFile(a, { name: 'x', mime: 'video/mp4', data: bytes(CHUNK * 50) }), /P2P_REJECTED/);
  assert.equal(sentChunks, 0, "거절하면 한 조각도 안 보냄");
});

test('중간에 내용이 바뀌면 받지 않고 실패 → 서버로 다시 보낼 수 있음', async () => {
  const [a, b] = pair((d) => { if (typeof d === 'string') return d; const u = new Uint8Array(d.slice(0)); if (u.length > 10) u[10] ^= 1; return u.buffer; });
  const got: Received[] = [];
  receiveFiles(b, 10_000_000, () => true, (f) => got.push(f));
  await assert.rejects(sendFile(a, { name: 'x', mime: 'image/png', data: bytes(1000) }), /P2P_REJECTED/);
  assert.equal(got.length, 0);
});

test('상대가 답이 없으면 시간 초과', async () => {
  const [a] = pair();
  await assert.rejects(sendFile(a, { name: 'x', mime: 'image/png', data: bytes(10) }, { timeoutMs: 30 }), /P2P_TIMEOUT/);
});

test('연결 신호: 1:1 방 상대만, 크기 제한', () => {
  const peers = new Map([['!dm:t', '@j:t']]);
  const ok = { type: SIG.offer, sender: '@j:t', content: { call: 'call12345', room: '!dm:t', sdp: 'v=0' } };
  assert.equal(acceptSignal(ok, peers)?.from, '@j:t');
  assert.equal(acceptSignal({ ...ok, sender: '@evil:t' }, peers), null);
  assert.equal(acceptSignal({ ...ok, content: { ...ok.content, room: '!other:t' } }, peers), null);
  assert.equal(acceptSignal({ ...ok, type: 'm.room.message' }, peers), null);
  assert.equal(acceptSignal({ ...ok, content: { ...ok.content, sdp: 'x'.repeat(30_000) } }, peers), null);
  const td = toDevice(SIG.answer, '@j:t', { call: 'call12345', room: '!dm:t', sdp: 'v=0' });
  assert.match(td.path, /^\/_matrix\/client\/v3\/sendToDevice\/com\.kkakkabatalk\.p2p\.answer\/[a-z0-9]+$/);
  assert.deepEqual(td.body, { messages: { '@j:t': { '*': { call: 'call12345', room: '!dm:t', sdp: 'v=0' } } } });
});
