// 까까바 흥정 게임쇼핑 서비스 워커: 화면 파일만 캐시한다. API(/api/)·포인트 요청은 절대 캐시하지 않는다.
const V = 'kkb-v16';
const CORE = ['./', './index.html', './manifest.webmanifest', './kkakkaba-symbol.svg', './kkakkaba-wordmark.png', './icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('kkb-v') && k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const roomId = e.notification.data?.roomId;
  if (typeof roomId !== 'string' || !roomId.startsWith('!')) return;
  const target = new URL(self.registration.scope);
  target.hash = `/talk/r/${encodeURIComponent(roomId)}`;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
    const existing = windows.find((client) => {
      const url = new URL(client.url);
      return url.origin === target.origin && url.pathname.startsWith(target.pathname);
    });
    if (existing) { await existing.navigate(target.href); return existing.focus(); }
    return self.clients.openWindow(target.href);
  }));
});
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/') || u.pathname.includes('/admin/')) return;
  if (r.mode === 'navigate') { // 화면: 네트워크 먼저, 끊기면 저장본
    e.respondWith(fetch(r).then((res) => { const c = res.clone(); caches.open(V).then((x) => x.put('./index.html', c)); return res; }).catch(() => caches.match('./index.html')));
    return;
  }
  if (/\/assets\/|\.(png|jpg|webp|svg|woff2)$/.test(u.pathname)) { // 이름에 해시가 붙은 파일·그림: 저장본 먼저
    e.respondWith(caches.match(r).then((hit) => hit || fetch(r).then((res) => { if (res.ok) { const c = res.clone(); caches.open(V).then((x) => x.put(r, c)); } return res; })));
  }
});
