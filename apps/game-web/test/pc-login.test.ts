import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeMatrix, listen } from './fake-matrix.ts';
import { MatrixClient } from '../src/talk/matrix.ts';
import { greetPc, offer, waitForPhone } from '../src/talk/pc-relay.ts';

test('QR로 PC 로그인: 숫자를 맞춘 뒤에만 토큰을 보냄, 암호문만 중계, 한 번만 사용', async (t) => {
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
  let shown = ''; const waiting = waitForPhone(o, (n) => { shown = n; }, stop.signal, 5), allow = await greetPc(phone, code);
  for (let i = 0; i < 400 && !shown; i++) await new Promise((ok) => setTimeout(ok, 5));
  assert.match(shown, /^\d{2}$/); assert.equal(seen.length, 1, '숫자를 맞추기 전에는 인사만 간다');
  await assert.rejects(allow(shown, 'wrong'), /비밀번호/); assert.equal(seen.length, 1);
  await allow(shown, 'test'); const got = await waiting;
  assert.equal(got.userId, '@minsu:kkakkabatalk.test');
  assert.ok(!seen.join().includes(got.token), '중계함에는 토큰이 그대로 보이지 않는다');
  assert.equal((await MatrixClient.loginToken(got.token, base)).userId, got.userId);
  await assert.rejects(MatrixClient.loginToken(got.token, base));
  // 남이 보낸 QR: 숫자가 다르면 멈추고, 같은 QR로는 다시 할 수 없다
  const evil = await offer('https://talk.test/'), before = seen.length, no = await greetPc(phone, new URLSearchParams(new URL(evil.url).hash.split('?')[1]).get('c')!);
  await assert.rejects(no('', 'test'), /숫자가 달라서/);
  for (let n = 0; n < 100; n++) await assert.rejects(no(String(n).padStart(2, '0'), 'test'), /숫자가 달라서/);
  assert.equal(seen.length, before + 1, '토큰은 나가지 않는다');
  await assert.rejects(waitForPhone(await offer('https://talk.test/'), () => {}, stop.signal, 5, Date.now() + 30), /2분/);
  stop.abort(); await assert.rejects(waitForPhone(o, () => {}, stop.signal, 5));
});
