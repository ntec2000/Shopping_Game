/** 설정 > 알림 > 소리 시험: 새 메시지 소리, 알람 소리, 휴대폰 알림을 차례로 울려 보고, 안 나면 볼 곳을 알려 준다 */
import { h, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { LOUD, playTone } from '../ui/tones.ts';
import { inApp } from '../ui/app-shell.ts';
import { buzz, playVoice } from './voice.ts';

const STEPS = ['휴대폰 위쪽에 소리 끔·진동 표시가 있으면 소리 단추나 빠른 설정에서 소리로 바꿔요.', '빠른 설정에서 방해 금지를 꺼요.',
  '휴대폰 설정 > 애플리케이션 > 삼성 인터넷(또는 Chrome) > 알림에서 알림과 소리를 켜요.', '홈 화면에 추가한 까까바톡은 브라우저의 사이트 설정 > kkakkabatalk.com > 알림을 허용으로 바꿔요.',
  '까까바톡 설정 > 알림의 방해 금지 시간과, 대화방 메뉴의 알림 끄기를 확인해요.'];

export function openSoundCheck() {
  const out = h('ul', { class: 'talk-list', 'aria-live': 'polite' }), line = (t: string) => out.append(h('li', {}, tr(t)));
  const run = async () => {
    out.replaceChildren();
    line(await playVoice(true) ? '새 메시지 소리를 냈어요.' : '새 메시지 소리를 브라우저가 막았어요. 화면을 한 번 누른 뒤 다시 해 보세요.');
    await new Promise((r) => setTimeout(r, 1800)); playTone('bell', { once: true }); line('알람 소리를 울렸어요.');
    line(buzz(true) ? '진동을 울렸어요. 느껴지지 않으면 휴대폰의 진동 설정을 확인해 주세요.' : '이 기기의 브라우저는 진동을 울릴 수 없어요.');
    if (!('Notification' in window) || Notification.permission !== 'granted') { line('휴대폰 알림이 허용되지 않았어요. 설정 > 알림 > 앱을 닫아도 알림 받기를 켜 주세요.'); return; }
    if (inApp()) { new Notification('까까바톡', { body: tr('소리 시험이에요. 이 알림에서 소리가 났나요?'), tag: 'kkb-test' }); line('휴대폰 알림을 보냈어요. 앱을 닫았을 때도 이렇게 울려요.'); return; }
    const reg = await navigator.serviceWorker?.getRegistration().catch(() => undefined);
    await reg?.showNotification('까까바톡', { ...LOUD, body: tr('소리 시험이에요. 이 알림에서 소리가 났나요?'), tag: 'kkb-test', icon: './icon-192.png' });
    line(reg ? '휴대폰 알림을 보냈어요. 이 소리는 휴대폰의 알림 소리예요.' : '휴대폰 알림을 보내지 못했어요. 페이지를 새로 고친 뒤 다시 해 보세요.');
  };
  const go = h('button', { class: 'btn btn--block', type: 'button', onclick: () => void run() }, '소리 시험');
  openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '소리 시험'), go, out, h('h3', { class: 'x-h' }, '소리가 안 날 때'), h('ol', {}, ...STEPS.map((t) => h('li', {}, t))),
    h('p', { class: 'muted' }, inApp() ? '앱을 닫아도 고른 소리와 진동으로 알려요. 휴대폰을 무음이나 진동으로 해 두면 그 설정을 따라요.' : '앱을 닫았을 때는 휴대폰의 기본 알림 소리가 나요. 고른 알림 소리와 알람 소리는 앱이 열려 있을 때만 나요.')), { label: '소리 시험' });
}
