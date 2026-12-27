// 까까바톡 게임쇼핑 서비스 워커: 화면 파일만 캐시한다. API(/api/)·포인트 요청은 절대 캐시하지 않는다.
const V = 'kkb-v29';
const CORE = ['./manifest.webmanifest', './kkakkaba-symbol.svg', './kkakkaba-talk-v2.svg', './kkakkaba-voice.mp3', './icon-192.png'];
function cacheableHtml(res) {
  return res.ok && !res.redirected && /^text\/html(?:;|$)/i.test(res.headers.get('content-type') || '')
    && !/\b(?:no-store|private)\b/i.test(res.headers.get('cache-control') || '');
}
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(V).then(async (cache) => {
    await cache.addAll(CORE.map((u) => new Request(u, { cache: 'reload' }))); // 이름이 같은 로고가 바뀌어도 새것을 받는다
    try {
      const res = await fetch('./index.html', { cache: 'no-store' });
      if (cacheableHtml(res)) await cache.put('./index.html', res);
    } catch { /* 연결 중인 화면은 계속 이용할 수 있다 */ }
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('kkb-v') && k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
// 앱을 닫아도 오는 알림. 대화 내용은 오지 않고, 어느 방인지만 온다 (talk-api/push.php)
self.addEventListener('push', (e) => e.waitUntil((async () => {
  let d = {}; try { d = e.data.json() ?? {}; } catch { /* 내용 없이 와도 알린다 */ }
  if ((await self.clients.matchAll({ type: 'window' })).some((w) => w.visibilityState === 'visible')) return; // 보고 있으면 앱이 직접 알린다
  const roomId = typeof d.r === 'string' ? d.r : '';
  if (self.navigator?.setAppBadge) await self.navigator.setAppBadge().catch(() => {}); // 몇 개인지는 서버가 보내지 않는다. 앱을 열면 숫자로 바뀐다
  let still = false; try { const q = await (await (await caches.open('kkb-set')).match('./quiet')).json(), t = new Date(), n = t.getHours() * 60 + t.getMinutes(); still = q.on === true && q.from !== q.to && (q.from < q.to ? n >= q.from && n < q.to : n >= q.from || n < q.to); } catch { /* 정하지 않음 */ }
  await self.registration.showNotification('까까바톡', { silent: still, renotify: !still, vibrate: still ? undefined : [200, 100, 200], body: typeof d.t === 'string' && d.t ? d.t : '새 메시지가 도착했어요.', tag: roomId || 'talk', icon: './icon-192.png', data: { roomId } });
})()));
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const roomId = e.notification.data?.roomId;
  const at = { mall: '/mall/my', login: '/security', news: '/notices', name: '/talk' }[roomId]; // 쇼핑몰 주문은 내 가게로, 다른 기기의 로그인은 보안 점검으로, 소식은 소식 채널로, 아이디·이름 안내는 톡으로(정하는 화면이 먼저 나온다)
  if (typeof roomId !== 'string' || (!at && !roomId.startsWith('!'))) return;
  const target = new URL(self.registration.scope);
  target.hash = at ?? `/${e.notification.data.board === true ? 'board' : 'talk/r'}/${encodeURIComponent(roomId)}`;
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
  // 인증·채팅 응답과 일회용 로그인 복귀 주소는 화면 캐시나 오프라인 대체에 사용하지 않는다.
  if (r.method !== 'GET' || u.origin !== location.origin || /\/(?:api|admin|_matrix|_synapse)(?:\/|$)/.test(u.pathname)
      || ['loginToken', 'kkb_sso', 'code', 'state'].some((key) => u.searchParams.has(key))) return;
  if (r.mode === 'navigate') { // 화면: 네트워크 먼저, 끊기면 저장본
    const appPath = new URL(self.registration.scope).pathname;
    if (u.search || (u.pathname !== appPath && u.pathname !== `${appPath}index.html`)) return;
    e.respondWith(fetch(r).then(async (res) => {
      if (cacheableHtml(res)) {
        try { const cache = await caches.open(V); await cache.put('./index.html', res.clone()); } catch { /* 화면은 네트워크 응답으로 계속 연다 */ }
      }
      return res;
    }).catch(() => caches.match('./index.html')));
    return;
  }
  if (/\/assets\/|\.(png|jpg|webp|svg|woff2|mp3)$/.test(u.pathname)) { // 이름에 해시가 붙은 파일·그림: 저장본 먼저
    e.respondWith(caches.match(r).then((hit) => hit || fetch(r).then((res) => { if (res.ok) { const c = res.clone(); caches.open(V).then((x) => x.put(r, c)); } return res; })));
  }
});
