import type { MatrixClient } from './matrix.ts';
import { toast, tr } from '../ui/dom.ts';
import { askApp, inApp } from '../ui/app-shell.ts';
import { buzzOn, ring, voiceOn } from './voice.ts';

/** 앱을 닫아도 오는 알림. 알림에는 대화 내용과 보낸 사람을 싣지 않는다 (talk-api/push.php, public/sw.js) */
const APP = 'com.kkakkabatalk.web', API = '/talk-api/push.php', KEY = 'kkb-push', MINE = 'kkb-push-key';
const same = (a: ArrayBuffer | null | undefined, b: Uint8Array) => !!a && a.byteLength === b.length && new Uint8Array(a).every((x, i) => x === b[i]);
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (x) => x.charCodeAt(0));
const worker = () => navigator.serviceWorker?.getRegistration() ?? Promise.resolve(undefined);
const allowed = () => 'Notification' in window && Notification.permission === 'granted';
export const pushOn = () => { try { return localStorage.getItem(KEY) === '1' && allowed(); } catch { return false; } };

type Sub = { endpoint: string; keys: { p256dh: string; auth: string } };
/** 안드로이드 앱은 화면(WebView)에 웹 푸시가 없어 앱이 대신 주소를 만든다. 0.5보다 옛 앱이나 구글 서비스가 없는 휴대폰은 null */
async function appSub(key: string): Promise<Sub | null> {
  const x = await askApp({ do: 'push', key });
  if (x.ok !== true) return null;
  try { const q = await (await (await caches.open('kkb-set')).match('./quiet'))?.json() as object | undefined; if (q) void askApp({ do: 'quiet', ...q }); } catch { /* 방해 금지 시간을 정하지 않음 */ }
  return { endpoint: String(x.endpoint), keys: { p256dh: String(x.key), auth: String(x.auth) } };
}
async function webSub(key: string): Promise<Sub | null> {
  const reg = await worker(), vapid = bytes(key); if (!reg?.pushManager) return null;
  let sub = await reg.pushManager.getSubscription();
  if (sub && !same(sub.options.applicationServerKey, vapid)) { await sub.unsubscribe(); sub = null; } // 서버 열쇠가 바뀌었다
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapid });
  return sub.toJSON() as Sub;
}
/** 켜면 true, 서버나 휴대폰이 아직 지원하지 않으면 false */
async function register(c: MatrixClient): Promise<boolean> {
  const r = await fetch(API, { redirect: 'error', signal: AbortSignal.timeout(10000) }); if (r.status === 404 || r.status === 503) return false;
  const { key, url } = await r.json() as { key: string; url: string }, sub = await (inApp() ? appSub(key) : webSub(key));
  if (!sub) return false;
  const { endpoint, keys } = sub;
  const ok = await fetch(API, { method: 'POST', redirect: 'error', headers: { Authorization: `Bearer ${c.session.token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint, key: keys.p256dh }), signal: AbortSignal.timeout(15000) });
  if (!ok.ok) throw new Error('push');
  const { mac } = await ok.json() as { mac: string };
  // append를 켜지 않아 이 휴대폰에서 먼저 로그인했던 사람의 알림은 오지 않는다
  await c.call('POST', '/pushers/set', { kind: 'http', app_id: APP, pushkey: keys.p256dh, app_display_name: '까까바톡', device_display_name: inApp() ? '까까바톡 앱' : '까까바톡 웹', lang: document.documentElement.lang || 'ko', append: false,
    data: { url, format: 'event_id_only', endpoint, auth: keys.auth, mac, text: tr('새 메시지가 도착했어요.'), login: tr('다른 기기에서 로그인했어요. 내가 아니면 비밀번호를 바꿔 주세요.') } });
  localStorage.setItem(KEY, '1'); localStorage.setItem(MINE, keys.p256dh);
  if (inApp()) void askApp({ do: 'note-off', tag: 'push-new' }); // '한 번 열어 주세요' 알림을 지운다
  return true;
}
let last: MatrixClient | null = null;
/** 앱을 열 때마다 조용히 다시 맞춘다(로그인이 바뀌면 서버가 예전 등록을 지운다). 안드로이드 앱은 휴대폰 알림을 허용한 사람이면 끄기 전까지 켜 둔다 */
export async function renewPush(c: MatrixClient) {
  if (!last && inApp()) addEventListener('kkb-push-new', () => { if (last) void renewPush(last).catch(() => {}); }); // 쉬는 동안 알림 주소가 바뀌면 앱이 부른다(Push.java)
  last = c;
  if (inApp()) { await (await import('./app-notes.ts')).appNotes(); tellApp(); }
  if (pushOn() || inApp() && allowed() && localStorage.getItem(KEY) !== '0') await register(c);
}

/** 앱을 닫은 동안의 음성과 진동. 그때는 화면이 없어 앱이 적어 둔 값을 쓴다 */
export const tellApp = () => { if (inApp()) void askApp({ do: 'alert', voice: voiceOn(), ring: ring(), buzz: buzzOn() }); };

export async function togglePush(c: MatrixClient) {
  if (pushOn()) {
    localStorage.setItem(KEY, '0');
    const sub = inApp() ? null : await (await worker())?.pushManager?.getSubscription(), key = sub?.toJSON().keys?.p256dh ?? localStorage.getItem(MINE);
    if (key) await c.call('POST', '/pushers/set', { kind: null, app_id: APP, pushkey: key });
    if (inApp()) await askApp({ do: 'push-off' }); await sub?.unsubscribe(); toast('앱을 닫으면 알리지 않아요.'); return;
  }
  if (!('Notification' in window)) { toast(/iPhone|iPad/.test(navigator.userAgent) ? '아이폰은 공유 단추에서 홈 화면에 추가한 뒤, 그 앱에서 켤 수 있어요.' : '이 브라우저는 알림을 쓸 수 없어요.', 'err'); return; }
  if (await Notification.requestPermission() !== 'granted') { toast(inApp() ? '알림이 꺼져 있어요. 휴대폰 설정의 까까바톡 알림에서 켤 수 있어요.' : '알림이 꺼져 있어요. 브라우저 설정에서 켤 수 있어요.', 'err'); return; }
  const on = await register(c).catch(() => null);
  toast(on ? '앱을 닫아도 새 메시지를 알려 드려요.' : on === null ? '앱을 닫았을 때 알림은 켜지 못했어요. 잠시 후 다시 눌러 주세요.' : '앱이 열려 있을 때 새 메시지를 알려 드려요.', on === null ? 'err' : undefined);
}
