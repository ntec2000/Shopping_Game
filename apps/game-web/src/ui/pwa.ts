// 앱처럼 설치(PWA) + 오프라인 안내 띠. 개발 서버에서는 서비스 워커를 쓰지 않는다.
import { h } from './dom.ts';

export function startPwa() {
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => { void navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {}); });
  }
  const bar = h('div', { class: 'offline', role: 'status', hidden: true }, '인터넷 연결이 끊겼어요. 연결되면 포인트 적립이 다시 돼요.');
  document.body.append(bar);
  const sync = () => { bar.hidden = navigator.onLine; };
  window.addEventListener('online', sync); window.addEventListener('offline', sync); sync();
}
