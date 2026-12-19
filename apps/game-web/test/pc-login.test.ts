import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeMatrix, listen } from './fake-matrix.ts';
import { MatrixClient } from '../src/talk/matrix.ts';
import { offer, sendToPc, waitForPhone } from '../src/talk/pc-relay.ts';

test('QR로 PC 로그인: 같은 숫자, 암호문만 중계, 한 번만 사용, 틀린 비밀번호 거절', async (t) => {
  const server = fakeMatrix(), base = await listen(server, 0), real = globalThis.fetch, boxes = new Map<string, string>(), seen: string[] = [];
  t.after(() => { globalThis.fetch = real; server.close(); server.closeAllConnections(); });
  globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    const rid = /^\/talk-api\/qr-login\.php\?rid=(.+)$/.exec(String(url))?.[1];
    if (!rid) return real(url, init);
    const out = (status: number, data: unknown) => new Response(JSON.stringify(data), { status });
    if (init?.method === 'POST') { if (boxes.has(rid)) return out(409, {}); boxes.set(rid, String(init.body)); seen.push(String(init.body)); return out(201, {}); }
    const b = boxes.get(rid); boxes.delete(rid); return b ? out(200, { box: JSON.parse(b) }) : out(404, { code: 'EMPTY' });
  }) as typeof fetch;
  const phone = new MatrixClient(await MatrixClient.login('minsu', 'test', base), base), stop = new AbortController();
  const o = await offer('https://talk.test/'), code = new URLSearchParams(new URL(o.url).hash.split('?')[1]).get('c')!;
  await assert.rejects(sendToPc(phone, code, 'wrong'), /비밀번호/); assert.equal(seen.length, 0);
  const waiting = waitForPhone(o, stop.signal, 5);
  const check = await sendToPc(phone, code, 'test'), got = await waiting;
  assert.equal(got.check, check); assert.equal(got.userId, '@minsu:kkakkabatalk.test');
  assert.ok(!seen.join().includes(got.token), '중계함에는 토큰이 그대로 보이지 않는다');
  assert.equal((await MatrixClient.loginToken(got.token, base)).userId, got.userId);
  await assert.rejects(MatrixClient.loginToken(got.token, base));
  await assert.rejects(waitForPhone(await offer('https://talk.test/'), stop.signal, 5, Date.now() + 30), /2분/);
  stop.abort(); await assert.rejects(waitForPhone(o, stop.signal, 5));
});
