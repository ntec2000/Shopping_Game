/** 친구 한 사람에 대한 일: 프로필 보기, 즐겨찾기·숨기기·이름 바꾸기·차단. 목록은 내 계정 설정에만 저장된다. */
import { h, set, toast, raw, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { addFriend, removeFriend, rename, setFlag, type FriendsData } from './kit/contacts.ts';
import { friendExtras } from './people-more.ts';
import { friendsOf, saveFriends, setBlocked } from './friends.ts';
import { askNicks, nickOf } from './nick.ts';
import { actBtn, avatar, roomHref, shortId } from './session.ts';
import { kindOf, type MatrixClient } from './matrix.ts';
import { storyOwner } from './moment-data.ts';

/** 스토리가 없거나 같은 방이 아닌 사람도 이름과 사진을 바로 그리게, 누른 자리에서 알던 것을 적어 둔다 */
export const known = new Map<string, { name: string; face?: string }>();
/** 프로필 사진을 누르면 그 사람의 스토리 화면으로 간다. 연 창으로 돌아가야 하면(back) 창으로 연다 */
export function openPerson(c: MatrixClient, id: string, name: string, face?: string, back?: () => void) {
  if (back) return openFull(c, id, name, face, back);
  known.set(id, { name, face }); location.hash = `#/story/${id === c.session.userId ? 'me' : encodeURIComponent(id)}`;
}
/** 꾸민 프로필(배경, 음악, D-Day, 통화). 이름 바꾸기, 숨기기, 차단은 오른쪽 위 관리에 있다 */
export const openFull = (c: MatrixClient, id: string, name: string, face?: string, back?: () => void) => void import('./profile-home.ts').then((x) => x.openHome(c, id, name, face, () => manage(c, id, name, face, back), back)).catch(() => toast('프로필을 불러오지 못했어요.', 'err'));
/** 1120판이 차단으로 내보낼 때 남긴 표시. 같은 방 사람에게 보여서 이제는 남기지 않고, 옛 표시만 풀 때 알아본다 */
export const BLOCK_REASON = 'kkb-block';
/** 차단하면 내 스토리·흔적 남기기 방에서도 내보내고 다시 못 들어오게 한다(서버가 막는다). 못 한 방의 수를 돌려준다 */
export async function banFromMine(c: MatrixClient, id: string, on = true): Promise<number> {
  const me = c.session.userId; let failed = 0;
  for (const r of c.rooms.values()) {
    if (r.invite || !['story', 'guestbook'].includes(kindOf(r)) || storyOwner(r) !== me) continue; // 방 만든 사람: 새 방에는 content.creator가 없어 보낸 사람으로 본다
    const st = r.members[id]?.membership;
    try {
      if (on && st !== 'ban') await c.ban(r.id, id); /* 까닭은 비워 둔다: 내 스토리·흔적 방에서 까닭 없는 내보내기는 차단 때문이다 */
      else if (!on && st === 'ban') { const m = await c.call<{ reason?: unknown }>('GET', `/rooms/${encodeURIComponent(r.id)}/state/m.room.member/${encodeURIComponent(id)}`); if (!m.reason || m.reason === BLOCK_REASON) await c.unban(r.id, id); /* 0521판이 까닭 없이 내보낸 것도 푼다 */ }
    } catch { failed++; } // 한 방이 안 돼도 나머지는 한다
  }
  return failed;
}
/** 차단하고 내 방에서 내보낸다. 다 되지 않으면 그렇게 알리고 다시 해 볼 수 있게 한다 */
export async function blockPerson(c: MatrixClient, id: string, on = true): Promise<boolean> {
  await setBlocked(c, id, on);
  const failed = await banFromMine(c, id, on);
  if (failed) toast(tr(on ? '차단은 했지만 내 스토리·흔적 방 {0}곳에서 아직 내보내지 못했어요. 다시 해 주세요.' : '차단은 풀었지만 내 스토리·흔적 방 {0}곳은 아직 막혀 있어요. 다시 해 주세요.').replace('{0}', String(failed)), 'err');
  return !failed;
}
/** 앱을 열면 한 번: 내 방명록을 열어 두고, 이미 차단해 둔 사람은 내 스토리·흔적 방에서 내보낸다 */
export async function sweepBlocked(c: MatrixClient) { await (await import('../pages/story.ts')).openMine(c).catch(() => {}); for (const id of Object.keys(c.account.get('m.ignored_user_list')?.ignored_users ?? {})) await banFromMine(c, id); }
export function manage(c: MatrixClient, id: string, name: string, face?: string, back?: () => void) {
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
    set(danger, h('p', {}, '이 사람의 메시지와 초대를 받지 않아요. 친구 화면 맨 아래에서 풀 수 있어요.'), actBtn('차단하기', 'btn--block', async () => { if (await blockPerson(c, id)) { m.close(); toast('차단했어요'); } }));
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
