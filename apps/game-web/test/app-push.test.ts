import test from 'node:test';
import assert from 'node:assert/strict';
import type { MatrixClient } from '../src/talk/matrix.ts';

test('안드로이드 앱: 닫아도 오는 알림을 앱의 주소로 등록하고, 끄면 지우고, 옛 앱이면 조용히 넘어간다', async () => {
  const g = globalThis as Record<string, unknown>, had = { window: g.window, localStorage: g.localStorage, fetch: g.fetch, addEventListener: g.addEventListener, document: g.document, caches: g.caches, Notification: g.Notification };
  const sent: Record<string, unknown>[] = [], calls: unknown[][] = [], store = new Map<string, string>(); let old = false, at = 'x';
  const bridge = { onmessage: null as ((e: { data: string }) => void) | null, postMessage(x: string) { const q = JSON.parse(x) as Record<string, unknown>; sent.push(q); const a = q.do === 'push' ? (old ? { ok: false } : { ok: true, endpoint: `https://fcm.googleapis.com/fcm/send/${at}`, key: 'PUB', auth: 'AUTH' }) : { ok: true }; queueMicrotask(() => bridge.onmessage!({ data: JSON.stringify({ id: q.id, ...a }) })); } };
  let changed: (() => void) | undefined; g.addEventListener = (k: string, f: () => void) => { if (k === 'kkb-push-new') changed = f; };
  const w = { KkbApp: bridge } as Record<string, unknown>; g.window = w;
  Object.defineProperty(w, 'Notification', { configurable: true, get: () => g.Notification, set: (v) => { g.Notification = v; } }); delete g.Notification; delete w.Notification;
  g.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  g.document = { documentElement: { lang: 'ko' } };
  g.caches = { open: async () => ({ match: async () => new Response('{"on":true,"from":1380,"to":420}') }) };
  g.fetch = async (_: string, o?: { method?: string }) => new Response(JSON.stringify(o?.method === 'POST' ? { mac: 'MAC' } : { key: 'VAPID', url: 'http://in/push' }));
  const c = { session: { token: 't' }, call: async (...a: unknown[]) => { calls.push(a); } } as unknown as MatrixClient;
  try {
    const { appNotes } = await import('../src/talk/app-notes.ts'); await appNotes(); g.Notification = w.Notification; // 브라우저에서는 둘이 같은 것
    const { renewPush, pushOn } = await import('../src/talk/push.ts');
    old = true; await renewPush(c); assert.equal(calls.length, 0); assert.equal(pushOn(), false);
    old = false; await renewPush(c); assert.equal(pushOn(), true);
    const body = calls[0]![2] as { pushkey: string; data: Record<string, string> };
    assert.deepEqual([body.pushkey, body.data.endpoint, body.data.auth, body.data.mac], ['PUB', 'https://fcm.googleapis.com/fcm/send/x', 'AUTH', 'MAC']);
    assert.equal(sent.find((x) => x.do === 'push')!.key, 'VAPID'); assert.equal(sent.find((x) => x.do === 'quiet')!.from, 1380); assert.deepEqual([sent.at(-1)!.do, sent.at(-1)!.tag], ['note-off', 'push-new']);
    at = 'y'; changed!(); await new Promise((ok) => setTimeout(ok, 30)); assert.equal((calls.at(-1)![2] as typeof body).data.endpoint, 'https://fcm.googleapis.com/fcm/send/y', '쉬는 동안 바뀐 주소를 다시 등록한다');
    store.set('kkb-push', '0'); const n = calls.length; await renewPush(c); changed!(); await new Promise((ok) => setTimeout(ok, 30)); assert.equal(calls.length, n, '끈 사람은 다시 켜지 않는다');
  } finally { Object.assign(g, had); }
});
