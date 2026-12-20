/** 작은 대화: 메시지 하나에 달린 답을 따로 모아 본다. 단체방의 '주제별 대화'도 같은 창을 쓴다 */
import { h, raw, set } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { time, txnId } from '../talk/session.ts';
import { threadOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { sendMessageKey } from '../talk/keyboard.ts';
import { TOPIC } from '../talk/app/community2.ts';
import { membersOf, mentionBar, openReport } from '../talk/room-tools.ts';
import { action, confirmAction, field, safeText } from './club.ts';
import { nameOf, who } from './post-card.ts';

export function openSide(c: MatrixClient, roomId: string, root: string, canWrite: boolean) {
  const now = (): Room | undefined => c.rooms.get(roomId), me = c.session.userId, r0 = now(); if (!r0) return;
  const head = h('p', { class: 'talk-quote' }), list = h('ul', { class: 'pc-comments', 'aria-live': 'polite' }), text = field('이 대화에 쓰기', 4000, true); text.rows = 1;
  let sig = '', txn = { text: '', id: '' };
  const draw = () => {
    const r = now(); if (!r) return;
    const top = r.msgs.find((m) => m.id === root), all = r.msgs.filter((m) => threadOf(m) === root), next = JSON.stringify([top?.body, all.map((m) => [m.id, m.body])]);
    if (next === sig) return; sig = next;
    head.textContent = top ? `${nameOf(r, top.sender)}: ${top.body}` : '';
    set(list, ...(all.length ? all.map((m) => h('li', {}, who(r, m.sender, time(m.ts)), h('p', {}, raw(m.body)),
      m.sender === me ? action('삭제', async () => confirmAction('이 글을 모두에게서 지울까요?', async () => { await c.remove(roomId, m.id, txnId()); })) : action('신고하기', async () => { openReport(c, r, m); }))) : [h('li', {}, '첫 글을 남겨 보세요.')]));
    list.lastElementChild?.scrollIntoView({ block: 'nearest' });
  };
  const send = action('보내기', async () => {
    const r = now(), t = text.value.trim(); if (!r || !t) return;
    const body = r.msgs.find((m) => m.id === root)?.content?.[TOPIC] ? safeText(r, me, t) : t; // 커뮤니티 주제는 자동 관리 규칙을 따른다
    if (txn.text !== body) txn = { text: body, id: txnId() }; // 다시 눌러도 한 번만 올라간다
    await c.send(roomId, body, txn.id, root, membersOf(r, me), root);
    txn = { text: '', id: '' }; text.value = ''; text.focus();
  });
  text.addEventListener('keydown', (e) => { if (sendMessageKey(e, matchMedia('(pointer: fine)').matches)) { e.preventDefault(); send.click(); } });
  openModal(h('div', { class: 'sheet club' }, h('h2', {}, '작은 대화'), head, list, ...(canWrite ? [mentionBar(text, () => membersOf(now() ?? r0, me)), h('div', { class: 'pc-reply' }, text, send)] : [])), { label: '작은 대화', onClose: () => removeEventListener('kkb-talk', draw) });
  addEventListener('kkb-talk', draw); draw();
}
