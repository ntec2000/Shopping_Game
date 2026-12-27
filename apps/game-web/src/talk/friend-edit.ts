/** 친구 목록 편집: 여러 명을 한꺼번에 즐겨찾기에서 빼고, 숨기고, 지우고, 차단한다 */
import './settings.css';
import { h, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { blockedOf, friendsOf, saveFriends } from './friends.ts';
import { friendList, removeFriend, setFlag } from './kit/contacts.ts';
import type { MatrixClient } from './matrix.ts';
import { actBtn, avatar, paint, shortId } from './session.ts';
import { sure } from '../ui/sure.ts';

export function openEdit(c: MatrixClient) {
  const me = c.session.userId, picked = new Set<string>(), box = h('div', {}), bar = h('div', { class: 'set-bar' });
  const faces = new Map<string, { name: string; avatar?: string }>(); for (const r of c.rooms.values()) for (const [id, m] of Object.entries(r.members)) faces.set(id, m);
  const each = async (done: string, f: (d: ReturnType<typeof friendsOf>, id: string) => ReturnType<typeof friendsOf>) => { if (!picked.size) throw new Error('친구를 먼저 골라 주세요.'); let d = friendsOf(c); const n = picked.size; for (const id of picked) d = f(d, id); await saveFriends(c, d); end(n, done); };
  const end = (n: number, done: string) => { picked.clear(); paint(); draw(); toast(tr(done).replace('{0}', String(n))); };
  const face = (id: string, name: string) => [avatar(name, faces.get(id)?.avatar, id), h('span', { class: 'talk-row__t' }, h('b', {}, raw(name)), h('small', {}, raw(shortId(id, me))))];
  const draw = () => {
    const all = friendList(friendsOf(c), new Map([...faces].map(([id, m]) => [id, m.name])), blockedOf(c)), fav = all.filter((f) => f.fav);
    set(box, fav.length ? h('h3', {}, `즐겨찾기 ${fav.length}`) : null, fav.length ? h('ul', { class: 'talk-list' }, ...fav.map((f) => h('li', { class: 'talk-row' }, ...face(f.id, f.name), actBtn('해제', 'btn--sm btn--ghost', async () => { await saveFriends(c, setFlag(friendsOf(c), f.id, 'fav', false)); paint(); draw(); })))) : null,
      h('h3', {}, `친구 ${all.length}`), all.length ? h('ul', { class: 'talk-list talk-pick' }, ...all.map((f) => { const b = h('input', { type: 'checkbox', checked: picked.has(f.id) }); b.onchange = () => { if (b.checked) picked.add(f.id); else picked.delete(f.id); mark(); }; return h('li', {}, h('label', { class: 'talk-row' }, ...face(f.id, f.name), b)); })) : h('p', { class: 'muted' }, '아직 친구가 없어요.')); mark();
  };
  const buttons = [actBtn('즐겨찾기', 'btn--sm btn--ghost', () => each('{0}명을 즐겨찾기에 넣었어요.', (d, id) => setFlag(d, id, 'fav', true))), actBtn('숨김', 'btn--sm btn--ghost', () => each('{0}명을 목록에서 숨겼어요.', (d, id) => setFlag(d, id, 'hidden', true))),
    actBtn('삭제', 'btn--sm btn--ghost', async () => { if (picked.size && !await sure(tr('고른 친구를 목록에서 지울까요? 대화는 남아 있어요.'))) return; await each('{0}명을 친구에서 뺐어요.', (d, id) => removeFriend(d, id)); }),
    actBtn('차단', 'btn--sm btn--ghost', async () => { if (!picked.size) throw new Error('친구를 먼저 골라 주세요.'); if (!await sure(tr('고른 사람을 차단할까요? 메시지와 초대를 받지 않아요.'))) return; const l = [...picked]; const { blockPerson } = await import('./people.ts'); let ok = true; for (const id of l) ok = await blockPerson(c, id) && ok; if (ok) end(l.length, '{0}명을 차단했어요.'); else { picked.clear(); paint(); draw(); } })];
  const mark = () => { for (const b of buttons) b.disabled = !picked.size; };
  set(bar, ...buttons); draw();
  openModal(h('section', { class: 'sheet talk-ask set-in' }, h('h2', {}, '목록 편집'), box, bar), { label: '목록 편집' });
}
