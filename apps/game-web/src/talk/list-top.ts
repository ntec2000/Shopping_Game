/** 톡 목록 오른쪽 위 메뉴: 새 단톡방, 여러 명에게 보내기, 책갈피, 모두 읽음 */
import { h, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { friendsOf } from './friends.ts';
import { toggleBookmark, BOOKMARKS } from './kit/extras.ts';
import { openMarks as openNameMarks } from './marks.ts';
import { markedUnread } from './list-settings.ts';
import { isChat, type MatrixClient } from './matrix.ts';
import { menuRow } from './menu-ui.ts';
import { contacts, openNewChat } from './new-chat.ts';
import { savedBookmarks } from './room-plus.ts';
import { actBtn, avatar, roomHref, txnId } from './session.ts';
import { strangerOf } from './stranger.ts';

const MAX = 20; // 한 번에 보낼 수 있는 친구 수: 광고 뿌리기를 막는다
export function openTop(c: MatrixClient) {
  const go = (to: string) => async () => { m.close(); location.hash = to; }, then = (f: () => void) => async () => { m.close(); f(); };
  const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '채팅 메뉴'), menuRow('새 단톡방', then(() => openNewChat(c, true))), menuRow('여러 명에게 보내기', then(() => openMany(c))), menuRow('책갈피한 메시지', then(() => openMarks(c))),
    menuRow('모두 읽음', async () => { await readAll(c); m.close(); }), menuRow('일정', go('#/calendar')), menuRow('기념일', go('#/anniv')), menuRow('이름 옆 표시', then(() => openNameMarks(c))), menuRow('로그인한 기기', go('#/security')), menuRow('설정', go('#/settings'))), { label: '채팅 메뉴' });
}
export async function readAll(c: MatrixClient) {
  const list = [...c.rooms.values()].filter((x) => isChat(x) && !x.invite && (x.unread || markedUnread(x))), done = await Promise.allSettled(list.map((x) => c.read(x, !!strangerOf(c, x))));
  if (done.some((x) => x.status === 'rejected')) throw new Error('일부 대화는 읽음으로 바꾸지 못했어요.'); toast('모두 읽음으로 바꿨어요.');
}
function openMarks(c: MatrixClient) {
  const list = h('div', { class: 'talk-marks' }), draw = () => { const all = savedBookmarks(c); set(list, ...all.map((b) => h('div', {}, h('a', { href: roomHref(b.roomId), onclick: () => m.close() }, raw(b.preview)), actBtn('빼기', 'btn--ghost btn--sm', async () => { await c.setAccount(BOOKMARKS, { items: toggleBookmark(savedBookmarks(c), b) }); draw(); }))), all.length ? null : h('p', { class: 'muted' }, '아직 없어요. 메시지를 길게 눌러 내 할 일·책갈피에서 넣어요.')); };
  const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '책갈피한 메시지'), list), { label: '책갈피한 메시지' }); draw();
}
/** 친구마다 1:1 대화로 따로 보낸다. 받는 사람은 다른 사람에게도 갔는지 모른다 */
function openMany(c: MatrixClient) {
  const mine = friendsOf(c).friends, all = contacts(c).filter((x) => mine[x.id]), picked = new Set<string>(), text = h('textarea', { class: 'inp', rows: 3, maxlength: 1000, 'aria-label': '보낼 내용', placeholder: '보낼 내용' }), n = h('p', { class: 'muted', role: 'status' });
  const rows = all.map((x) => { const box = h('input', { type: 'checkbox', onchange: () => { if (box.checked && picked.size >= MAX) { box.checked = false; toast(tr('한 번에 {0}명까지 고를 수 있어요.').replace('{0}', String(MAX)), 'err'); return; } if (box.checked) picked.add(x.id); else picked.delete(x.id); count(); } }); return { x, el: h('li', {}, h('label', { class: 'talk-row' }, avatar(x.name, x.avatar, x.id), h('span', { class: 'talk-row__t' }, h('b', {}, raw(x.name))), box)) , box }; });
  const count = () => { n.textContent = tr('{0}명 선택').replace('{0}', String(picked.size)); go.disabled = !picked.size || !text.value.trim(); };
  const go = actBtn('보내기', 'btn--block', async () => {
    const body = text.value.trim(); let sent = 0;
    for (const { x, box } of rows) { if (!picked.has(x.id)) continue; try { await c.send(await c.openDm(x.id), body, txnId()); picked.delete(x.id); box.checked = false; sent++; } catch { /* 못 보낸 친구는 고른 채로 남겨 다시 보내게 한다 */ } }
    count(); if (picked.size) throw new Error(tr('{0}명에게 보내지 못했어요. 다시 눌러 주세요.').replace('{0}', String(picked.size))); m.close(); toast(tr('{0}명에게 보냈어요.').replace('{0}', String(sent)));
  });
  text.addEventListener('input', () => count());
  const m = openModal(h('section', { class: 'sheet talk-ask talk-pick' }, h('h2', {}, '여러 명에게 보내기'), h('p', { class: 'muted' }, '친구마다 1:1 대화로 따로 가요. 단톡방이 생기지 않아요.'), text, rows.length ? h('ul', { class: 'talk-list' }, ...rows.map((r) => r.el)) : h('p', {}, '아직 친구가 없어요.'), n, go), { label: '여러 명에게 보내기' }); count();
}
