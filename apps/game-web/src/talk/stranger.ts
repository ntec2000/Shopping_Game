/** 친구가 아닌 사람이 먼저 건 1:1 대화: 조심할 점과 차단·추가·신고. 답하거나 친구로 더하기 전에는 읽음을 상대에게 알리지 않는다 */
import { h, toast } from '../ui/dom.ts';
import { addFriend } from './kit/contacts.ts';
import { blockedOf, friendsOf, saveFriends } from './friends.ts';
import { others, type MatrixClient, type Room } from './matrix.ts';
import { isShopChat } from './shop-chat.ts';
import { actBtn, paint } from './session.ts';

export function strangerOf(c: MatrixClient, r: Room): string {
  const me = c.session.userId, o = others(r, me), who = o[0];
  if (r.invite || r.title || o.length !== 1 || !who || isShopChat(r) || friendsOf(c).friends[who] || blockedOf(c).includes(who)) return '';
  return r.state.get('m.room.create|')?.sender === who && r.msgs.length && !r.msgs.some((m) => m.sender === me) ? who : '';
}
export function strangerCard(c: MatrixClient, r: Room, who: string): HTMLElement {
  const last = [...r.msgs].reverse().find((m) => m.sender === who && !m.deleted);
  return h('section', { class: 'talk-stranger', 'aria-label': '친구가 아닌 사람' }, h('p', {}, h('b', {}, '친구가 아닌 사람이 보낸 대화예요.'), ' ', '답장하거나 친구로 추가하기 전에는 내가 읽었는지 상대에게 보이지 않아요.'),
    h('p', { class: 'muted' }, '계정에 문제가 생겼다며 링크를 보내거나 인증번호, 비밀번호, 송금을 요구하면 사기예요. 까까바톡은 채팅으로 이런 것을 묻지 않아요.'),
    h('div', {}, actBtn('차단', 'btn--ghost btn--sm', async () => { if (await (await import('./people.ts')).blockPerson(c, who)) { toast('차단했어요'); location.hash = '#/talk'; } }),
      last ? actBtn('신고', 'btn--ghost btn--sm', async () => (await import('./room-tools.ts')).openReport(c, r, last)) : null,
      actBtn('친구 추가', 'btn--sm', async () => { await saveFriends(c, addFriend(friendsOf(c), who, Date.now())); toast('친구로 추가했어요'); paint(); })));
}
