/** 친구 한 사람에 대한 일: 프로필 보기, 즐겨찾기·숨기기·이름 바꾸기·차단. 목록은 내 계정 설정에만 저장된다. */
import { h, set, toast, raw, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { addFriend, removeFriend, rename, setFlag, type FriendsData } from './kit/contacts.ts';
import { friendExtras } from './people-more.ts';
import { friendsOf, saveFriends, setBlocked } from './friends.ts';
import { askNicks, nickOf } from './nick.ts';
import { actBtn, avatar, roomHref, shortId } from './session.ts';
import { kindOf, stateOf, type MatrixClient } from './matrix.ts';
const str = (v: unknown) => typeof v === 'string' ? v : '';

/** 프로필 홈을 연다. 이름 바꾸기, 숨기기, 차단은 오른쪽 위 관리에 있다 */
export const openPerson = (c: MatrixClient, id: string, name: string, face?: string, back?: () => void) => void import('./profile-home.ts').then((x) => x.openHome(c, id, name, face, () => manage(c, id, name, face, back), back)).catch(() => toast('프로필을 불러오지 못했어요.', 'err'));
/** 차단하면 내 스토리·흔적 남기기 방에서도 내보내고 다시 못 들어오게 한다(서버가 막는다). 풀기는 친구 화면에서 */
export async function banFromMine(c: MatrixClient, id: string, on = true) {
  const me = c.session.userId;
  for (const r of c.rooms.values()) {
    if (r.invite || !['story', 'guestbook'].includes(kindOf(r)) || str(stateOf(r, 'm.room.create').creator) !== me) continue;
    const st = r.members[id]?.membership;
    try { if (on && st !== 'ban') await c.ban(r.id, id); else if (!on && st === 'ban') await c.unban(r.id, id); } catch { /* 한 방이 안 돼도 나머지는 한다 */ }
  }
}
function manage(c: MatrixClient, id: string, name: string, face?: string, back?: () => void) {
  const d = friendsOf(c), f = d.friends[id], about = h('div', { class: 'talk-world' }, '');
  const idLine = h('p', { class: 'muted' }), drawId = () => set(idLine, raw(/^@(kakao|naver|google)_/.test(id) && !nickOf(id) ? '' : shortId(id, c.session.userId))); drawId(); void askNicks([id]).then(drawId); // 간편 로그인 원래 아이디는 보이지 않는다
  let closed = false, cleanup = () => {};
  const save = async (next: FriendsData, done: string) => { await saveFriends(c, next); m.close(); toast(done); };
  const label = h('input', { class: 'inp', maxlength: 20, value: f?.name ?? '', placeholder: name });
  const why = h('input', { class: 'inp', maxlength: 200, placeholder: '신고하는 까닭 (선택)', 'aria-label': '신고하는 까닭' });
  const report = h('div', {}, actBtn('신고', 'btn--ghost btn--block', async () => {
    set(report, why, actBtn('신고하기', 'btn--block', async () => { await c.call('POST', `/users/${encodeURIComponent(id)}/report`, { reason: why.value.trim() || '사용자 신고' }); m.close(); toast('신고했어요. 운영자가 확인해요.'); }));
  }));
  const danger = h('div', {}, actBtn('차단', 'btn--ghost btn--block', async () => {
    set(danger, h('p', {}, '이 사람의 메시지와 초대를 받지 않아요. 친구 화면 맨 아래에서 풀 수 있어요.'), actBtn('차단하기', 'btn--block', async () => { await setBlocked(c, id, true); await banFromMine(c, id); m.close(); toast('차단했어요'); }));
  }));
  const m = openModal(h('div', { class: 'sheet talk-ask' },
    h('div', { class: 'talk-face' }, avatar(name, face)), h('h2', {}, raw(f?.name ?? name)), idLine, ...friendExtras(c, id, (to) => { m.close(); location.hash = to; }), about,
    actBtn('대화하기', 'btn--block', async () => { const room = await c.openDm(id); m.close(); location.hash = roomHref(room); }),
    f ? h('div', { class: 'talk-mine' },
      actBtn(f.fav ? '즐겨찾기 풀기' : '즐겨찾기', 'btn--sm btn--ghost', () => save(setFlag(d, id, 'fav', !f.fav), f.fav ? '즐겨찾기를 풀었어요' : '즐겨찾기에 넣었어요')),
      actBtn(f.hidden ? '다시 보이기' : '숨기기', 'btn--sm btn--ghost', () => save(setFlag(d, id, 'hidden', !f.hidden), f.hidden ? '목록에 다시 보여요' : '목록에서 숨겼어요')),
      actBtn('친구 삭제', 'btn--sm btn--ghost', () => save(removeFriend(d, id), '친구에서 뺐어요. 대화는 남아 있어요.')))
      : actBtn('친구로 추가', 'btn--ghost btn--block', () => save(addFriend(d, id, Date.now()), '친구로 추가했어요')),
    f ? h('div', {}, h('label', { class: 'field' }, '나에게만 보이는 이름', label), actBtn('이름 저장', 'btn--ghost btn--block', () => save(rename(d, id, label.value), '이름을 바꿨어요'))) : null, report, danger), { label: `${name} 프로필`, onClose: () => { closed = true; cleanup(); if (back) setTimeout(back, 0); } }); // 추천 친구에서 열었으면 관리 창을 닫을 때 그 창으로
  void import('./profile-extra.ts').then((p) => { if (!closed) cleanup = p.profileDetails(c, id, about); }).catch(() => { if (!closed) about.textContent = tr('프로필을 불러오지 못했어요.'); });
}
