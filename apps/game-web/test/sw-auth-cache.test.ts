import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

function worker(response: Response, scope = 'https://example.test/') {
  const listeners: Record<string, (event: any) => void> = {};
  const stored: string[] = [];
  const precached: string[] = [];
  const self = { registration: { scope }, skipWaiting: async () => {}, addEventListener: (name: string, fn: (event: any) => void) => { listeners[name] = fn; } };
  const caches = { open: async () => ({ addAll: async (reqs: { url: string; cache: string }[]) => { for (const q of reqs) { assert.equal(q.cache, 'reload'); precached.push(q.url); } }, put: async (key: string) => { stored.push(key); } }), match: async () => undefined };
  runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), {
    Request: class { url: string; cache: string; constructor(url: string, init: { cache: string }) { this.url = url; this.cache = init.cache; } },
    self, URL, location: { origin: 'https://example.test' }, caches, fetch: async () => response,
  });
  return { listeners, stored, precached };
}

test('설치 중에도 비공개 시작 화면을 미리 저장하지 않는다', async () => {
  for (const [policy, expected] of [['no-store', false], ['private', false], ['public', true]] as const) {
    const w = worker(new Response('body', { headers: { 'Content-Type': 'text/html', 'Cache-Control': policy } }));
    let pending: Promise<void> | undefined;
    w.listeners.install!({ waitUntil: (promise: Promise<void>) => { pending = promise; } });
    await pending;
    assert.ok(w.precached.includes('./kkakkaba-talk-v2.svg'));
    assert.equal(w.precached.includes('./'), false);
    assert.equal(w.precached.includes('./index.html'), false);
    assert.equal(w.stored.includes('./index.html'), expected);
  }
});

test('Matrix 인증과 로그인 콜백은 서비스 워커에서 가로채거나 저장하지 않는다', () => {
  const w = worker(new Response('ok'));
  for (const path of ['/_matrix/client/v3/login', '/_synapse/client/oidc/callback', '/?loginToken=secret', '/?kkb_sso=state', '/?code=secret&state=state', '/?email=private', '/member/profile']) {
    let intercepted = false;
    w.listeners.fetch!({ request: { url: `https://example.test${path}`, method: 'GET', mode: 'navigate' }, respondWith: () => { intercepted = true; } });
    assert.equal(intercepted, false, path);
  }
  assert.deepEqual(w.stored, []);
});

test('하위 경로 배포에서는 해당 앱의 시작 화면만 오프라인 화면으로 저장한다', async () => {
  const w = worker(new Response('body', { headers: { 'Content-Type': 'text/html' } }), 'https://example.test/reward/');
  let pending: Promise<Response> | undefined;
  w.listeners.fetch!({ request: { url: 'https://example.test/reward/', method: 'GET', mode: 'navigate' }, respondWith: (p: Promise<Response>) => { pending = p; } });
  assert.ok(pending);
  await pending;
  assert.deepEqual(w.stored, ['./index.html']);
  let intercepted = false;
  w.listeners.fetch!({ request: { url: 'https://example.test/reward/private', method: 'GET', mode: 'navigate' }, respondWith: () => { intercepted = true; } });
  assert.equal(intercepted, false);
});

test('일반 페이지는 캐시하되 비공개·no-store 응답은 저장하지 않는다', async () => {
  for (const [headers, expected] of [
    [{ 'Content-Type': 'text/html; charset=utf-8' }, true],
    [{ 'Content-Type': 'text/html', 'Cache-Control': 'no-store' }, false],
    [{ 'Content-Type': 'text/html', 'Cache-Control': 'private, max-age=0' }, false],
    [{ 'Content-Type': 'application/json' }, false],
  ] as const) {
    const w = worker(new Response('body', { status: 200, headers }));
    let result: Promise<Response> | undefined;
    w.listeners.fetch!({ request: { url: 'https://example.test/', method: 'GET', mode: 'navigate' }, respondWith: (promise: Promise<Response>) => { result = promise; } });
    assert.ok(result);
    await result;
    assert.equal(w.stored.includes('./index.html'), expected);
  }
});

test('로그인 복귀 주소가 같은 출처 요청의 Referer로 전달되지 않도록 설정한다', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const apache = readFileSync(new URL('../../../deploy/reward.htaccess', import.meta.url), 'utf8');
  assert.match(html, /name="referrer"\s+content="no-referrer"/);
  assert.match(apache, /Referrer-Policy\s+"no-referrer"/);
});
