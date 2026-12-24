/** 멀티프로필 화면과 맞추기 */
import './settings.css';
import { acts, h, raw, set, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { shrinkKeep } from '../ui/image.ts';
import { friendsOf } from './friends.ts';
import { friendList } from './kit/contacts.ts';
import { others, type MatrixClient } from './matrix.ts';
import { faceFor, MULTI, MULTI_MAX, readMulti, type Multi } from './multi-data.ts';
import { actBtn, avatar, jpegBlob } from './session.ts';

const listOf = (c: MatrixClient) => readMulti(c.account.get(MULTI));
/** 1:1 대화방마다 내 이름표를 정한 대로 맞춘다. 기본 프로필을 바꾸면 서버가 모든 방을 덮으므로 그 뒤에도 부른다. was: 방금 목록에서 빠진 친구 */
export async function syncMulti(c: MatrixClient, was: readonly string[] = []) {
  const me = c.session.userId, list = listOf(c), mine = new Set([...was, ...list.flatMap((x) => x.to)]); if (!mine.size) return;
  for (const r of c.rooms.values()) {
    const o = others(r, me); if (r.invite || r.title || o.length !== 1 || !mine.has(o[0]!)) continue;
    const want = faceFor(list, o[0]!, c.me), now = r.members[me]; if (!now || now.name === want.name && (now.avatar || '') === (want.avatar ?? '')) continue;
    await c.setState(r.id, 'm.room.member', { membership: 'join', displayname: want.name, ...(want.avatar && { avatar_url: want.avatar }) }, me);
  }
}
export function openMulti(c: MatrixClient) {
  const box = h('div', {}), save = async (l: Multi[], was: string[] = []) => { await c.setAccount(MULTI, { list: l }); await syncMulti(c, was); draw(); };
  const edit = (old?: Multi) => {
    const name = h('input', { class: 'inp', maxlength: 30, value: old?.name ?? '', 'aria-label': '이름' }), pic = h('div', { class: 'own-face' }), file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true }); let mxc = old?.avatar;
    const show = () => set(pic, avatar(name.value || c.me.name, mxc, c.session.userId)); show();
    file.onchange = () => void (async () => { const f = file.files?.[0]; if (!f) return; try { mxc = await c.upload(jpegBlob(await shrinkKeep(f, 512)), 'face.jpg'); show(); } catch { toast('이 사진은 쓸 수 없어요.', 'err'); } })();
    const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, old ? '멀티프로필 고치기' : '멀티프로필 만들기'), pic, actBtn('사진 바꾸기', 'btn--ghost', async () => file.click()), file, h('label', { class: 'field' }, '이름', name), acts(actBtn('저장', 'btn--block', async () => {
      const n = name.value.trim(); if (!n) throw new Error('이름을 적어 주세요.'); const x: Multi = { id: old?.id ?? crypto.randomUUID(), name: n, ...(mxc && { avatar: mxc }), to: old?.to ?? [] };
      await save(old ? listOf(c).map((y) => y.id === old.id ? x : y) : [...listOf(c), x]); m.close(); if (!old) pick(x);
    }), old ? actBtn('이 프로필 지우기', 'btn--ghost btn--block', async () => { await save(listOf(c).filter((y) => y.id !== old.id), old.to); m.close(); }) : null)), { label: '멀티프로필' });
  };
  const pick = (x: Multi) => {
    const names = new Map<string, string>(); for (const r of c.rooms.values()) for (const [id, p] of Object.entries(r.members)) names.set(id, p.name);
    const all = friendList(friendsOf(c), names, []).map((f) => ({ f, el: h('input', { type: 'checkbox', checked: x.to.includes(f.id) }) }));
    const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '이 프로필을 보여 줄 친구'), h('p', { class: 'muted' }, '고른 친구와의 1:1 대화에 이 이름과 사진이 보여요. 단톡방에는 기본 프로필이 보이고, 단톡방 메뉴에서 따로 정할 수 있어요.'),
      all.length ? h('ul', { class: 'talk-list talk-pick' }, ...all.map(({ f, el }) => h('li', {}, h('label', { class: 'talk-row' }, avatar(f.name, undefined, f.id), h('span', { class: 'talk-row__t' }, h('b', {}, raw(f.name))), el)))) : h('p', {}, '아직 친구가 없어요.'),
      actBtn('저장', 'btn--block', async () => { const to = all.filter((a) => a.el.checked).map((a) => a.f.id); await save(listOf(c).map((y) => y.id === x.id ? { ...y, to } : { ...y, to: y.to.filter((u) => !to.includes(u)) }), x.to); m.close(); toast('프로필을 보여 줄 친구를 정했어요.'); })), { label: '이 프로필을 보여 줄 친구' });
  };
  const draw = () => { const l = listOf(c); set(box, h('div', { class: 'talk-row' }, avatar(c.me.name, c.me.avatar, c.session.userId), h('span', { class: 'talk-row__t' }, h('b', {}, raw(c.me.name)), h('small', {}, '기본 프로필'))),
    ...l.map((x) => h('div', { class: 'talk-row' }, avatar(x.name, x.avatar, c.session.userId), h('span', { class: 'talk-row__t' }, h('b', {}, raw(x.name)), h('small', {}, `친구 ${x.to.length}명에게 보여요`)), actBtn('고치기', 'btn--sm btn--ghost', async () => edit(x)), actBtn('친구 관리', 'btn--sm btn--ghost', async () => pick(x)))),
    l.length < MULTI_MAX ? actBtn('멀티프로필 만들기', 'btn--block', async () => edit()) : h('p', { class: 'muted' }, `멀티프로필은 ${MULTI_MAX}개까지 만들 수 있어요.`)); };
  draw(); openModal(h('section', { class: 'sheet talk-ask set-in' }, h('h2', {}, '멀티프로필'), box, h('p', { class: 'muted' }, '상태 메시지와 배경은 모든 프로필이 같아요.')), { label: '멀티프로필' });
}
