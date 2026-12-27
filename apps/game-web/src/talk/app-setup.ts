/** 앱처럼 쓰기: 홈 화면 아이콘, 알림, 연락처를 한곳에서 켠다 */
import { h, set } from '../ui/dom.ts';
import { inApp } from '../ui/app-shell.ts';
import { installed, openInstall } from '../ui/install.ts';
import { openModal } from '../ui/modal.ts';
import type { MatrixClient } from './matrix.ts';
import { pushOn, togglePush } from './push.ts';
import { actBtn } from './session.ts';

export function openAppSetup(c: MatrixClient) {
  const list = h('ul', { class: 'talk-list' });
  const row = (title: string, why: string, done: boolean, name: string, go: () => Promise<unknown>) => h('li', {}, h('div', { class: 'talk-row' }, h('span', { class: 'talk-row__t' }, h('b', {}, title), h('small', {}, why)),
    done ? h('span', { class: 'adm-tag', 'data-s': 'ok' }, '켜짐') : actBtn(name, 'btn--sm', async () => { await go(); draw(); })));
  const draw = () => set(list, row('홈 화면 아이콘', '주소 칸 없이 전체 화면으로 열려요.', installed(), '만들기', openInstall),
    inApp() ? null : row('알림', '앱을 닫아도 새 메시지를 알려 드려요.', pushOn(), '켜기', () => togglePush(c)),
    row('연락처로 친구 찾기', '까까바톡을 쓰는 사람을 찾아 친구로 추가해요.', false, '찾기', async () => (await import('./phonebook.ts')).openPhonebook(c)));
  draw();
  openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '앱처럼 쓰기'), h('p', { class: 'muted' }, '설치 파일을 받지 않아도 돼요. 아이폰은 아이콘을 먼저 만들고, 그 아이콘으로 열어야 알림을 켤 수 있어요.'), list,
    h('p', { class: 'muted' }, '카메라, 마이크, 위치는 처음 쓸 때 휴대폰이 물어봐요.')), { label: '앱처럼 쓰기' });
}
