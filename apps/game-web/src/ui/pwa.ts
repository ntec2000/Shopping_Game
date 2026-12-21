// 앱처럼 설치(PWA) + 오프라인 안내 띠. 개발 서버에서는 서비스 워커를 쓰지 않는다.
import { h } from './dom.ts';

/** 서버의 첫 화면이 가리키는 새 첫 파일. 지금 것과 같거나 읽을 수 없으면 null */
export const newMain = (html: string, now: string) => { const m = /assets\/(main-[\w-]+\.js)/.exec(html)?.[1]; return m && m !== now ? m : null; };
const AWAY = 5 * 60_000; // 사진 고르기나 로그인처럼 잠깐 나갔다 온 것은 건드리지 않는다
/** 다시 열면 잃는 것이 있는지: 통화, 열린 창, 게임, 쓰던 글, 보내는 파일(beforeunload로 막는 화면) */
const busy = () => !!document.querySelector('.call, .call-mini, [role="dialog"], [role="alertdialog"], [contenteditable="true"]')
  || /^#\/(?:game|g|arcade|easy|trivia|live)\//.test(location.hash)
  || [...document.querySelectorAll<HTMLInputElement>('textarea, input')].some((x) => x.type === 'checkbox' || x.type === 'radio' ? x.checked !== x.defaultChecked : x.value !== x.defaultValue)
  || !dispatchEvent(new Event('beforeunload', { cancelable: true }));

/** 새 묶음이 올라오면: 오래 나갔다 돌아왔을 때 저절로 다시 열고, 그 밖에는 단추로 알린다 */
function watchVersion() {
  const now = /main-[\w-]+\.js/.exec(document.querySelector<HTMLScriptElement>('script[src*="assets/main-"]')?.src ?? '')?.[0];
  if (!now) return;
  let left = 0, asked = 0;
  const btn = h('button', { type: 'button' }, '새로고침'), bar = h('div', { class: 'offline newver', role: 'status', hidden: true }, '새 버전이 나왔어요.', btn);
  btn.addEventListener('click', () => location.reload()); document.body.append(bar);
  const check = async (back: boolean) => {
    if (document.hidden || (!back && Date.now() - asked < 60_000)) return;
    asked = Date.now();
    const next = await fetch('./index.html', { cache: 'no-store' }).then((r) => r.ok ? r.text() : '').then((t) => newMain(t, now)).catch(() => null);
    if (!next) return;
    if (back && !busy()) try { if (sessionStorage.getItem('kkb-ver') !== next) { sessionStorage.setItem('kkb-ver', next); location.reload(); return; } } catch { /* 저장소가 막히면 끝없이 다시 열릴 수 있어 단추만 보인다 */ }
    bar.hidden = false;
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) left = Date.now(); else void check(left > 0 && Date.now() - left >= AWAY); });
  setInterval(() => void check(false), 10 * 60_000);
  void check(false);
}

export function startPwa() {
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => { void navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {}); });
    watchVersion();
  }
  const bar = h('div', { class: 'offline', role: 'status', hidden: true }, '인터넷 연결이 끊겼어요. 연결되면 포인트 적립이 다시 돼요.');
  document.body.append(bar);
  const sync = () => { bar.hidden = navigator.onLine; };
  window.addEventListener('online', sync); window.addEventListener('offline', sync); sync();
}
