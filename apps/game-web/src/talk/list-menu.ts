import './list-menu.css';
import { h, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { actBtn } from './session.ts';
import { isChat, twins, type MatrixClient, type Room } from './matrix.ts';
import { markedUnread, putFolder, putHidden, putUnread, roomFolders, roomHidden } from './list-settings.ts';

export function openListMenu(c: MatrixClient, r: Room) {
  if (r.encrypted || r.invite) return;
  const rooms = twins(c.rooms, r, c.session.userId);
  const input = h('input', { class: 'inp', maxlength: 20, 'aria-label': '새 폴더 이름', placeholder: '새 폴더 이름' });
  const names = roomFolders([...c.rooms.values()].filter((x) => !x.encrypted && !roomHidden(c, x)));
  const select = h('select', { class: 'inp', 'aria-label': '기존 폴더' }, h('option', { value: '' }, '폴더 선택'), ...names.map((x) => h('option', { value: x }, x)));
  const m = openModal(h('section', { class: 'sheet talk-ask talk-list-menu' }, h('h2', {}, '대화 정리'),
    h('p', {}, '내 계정의 목록만 바뀌어요.'),
    actBtn(rooms.some(markedUnread) ? '안 읽음 표시 지우기' : '안 읽음으로 표시', 'btn--block', async () => { await putUnread(c, rooms, !rooms.some(markedUnread)); m.close(); }),
    actBtn('모든 대화 읽음으로', 'btn--ghost btn--block', async () => { const list = [...c.rooms.values()].filter((x) => isChat(x) && !x.invite && (x.unread || markedUnread(x))); const done = await Promise.allSettled(list.map((x) => c.read(x))); m.close(); if (done.some((x) => x.status === 'rejected')) throw new Error('일부 대화는 읽음으로 바꾸지 못했어요.'); toast('모두 읽음으로 바꿨어요.'); }),
    h('label', { class: 'field' }, '새 폴더 이름', input),
    actBtn('폴더 만들고 이 방 넣기', 'btn--block', async () => { await putFolder(c, rooms, input.value); m.close(); }),
    h('label', { class: 'field' }, '기존 폴더', select),
    actBtn('선택한 폴더에 넣기', 'btn--block', async () => { await putFolder(c, rooms, select.value); m.close(); }),
    ...roomFolders(rooms).map((name) => actBtn(`${name}에서 빼기`, 'btn--ghost', async () => { await putFolder(c, rooms, name, false); m.close(); })),
    h('p', { class: 'muted' }, '숨기기는 목록 정리예요. 대화가 암호화되거나 잠기지 않아요. 숨긴 방의 새 글 알림도 표시하지 않아요.'),
    actBtn(roomHidden(c, r) ? '숨김 해제' : '대화 숨기기', 'btn--block', async () => { await putHidden(c, r, !roomHidden(c, r)); m.close(); })), { label: '대화 정리' });
}
