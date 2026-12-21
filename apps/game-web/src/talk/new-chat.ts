/** 새 대화: 친구를 골라 1:1 또는 단체방을 만든다 */
import { h, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { friendList } from './kit/contacts.ts';
import { befriend, blockedOf, friendsOf } from './friends.ts';
import { actBtn, avatar, roomHref, shortId } from './session.ts';
import { secretRoom } from './kit/secure.ts';
import { findId, isNick } from './nick.ts';
import { fullId, others, type MatrixClient } from './matrix.ts';

/** 내 친구와 같은 방에 있는 사람 (차단한 사람 빼고) */
export function contacts(c: MatrixClient): { id: string; name: string; avatar?: string }[] {
  const me = c.session.userId, blocked = blockedOf(c), seen = new Map<string, { name: string; avatar?: string }>();
  for (const r of c.rooms.values()) if (!r.invite) for (const id of others(r, me)) if (!blocked.includes(id)) seen.set(id, r.members[id]!);
  const mine = friendList(friendsOf(c), new Map([...seen].map(([id, p]) => [id, p.name])), blocked);
  const rest = [...seen].filter(([id]) => !mine.some((f) => f.id === id)).map(([id, p]) => ({ id, name: p.name })).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  return [...mine, ...rest].map(({ id, name }) => ({ id, name, avatar: seen.get(id)?.avatar }));
}

/** group: 단톡방 만들기. 이름을 먼저 정하고, 사람은 나중에 링크로 불러도 된다 */
export function openNewChat(c: MatrixClient, group = false) {
  const all = contacts(c), picked = new Set<string>();
  const q = h('input', { class: 'inp', type: 'search', 'aria-label': '친구 찾기', placeholder: '이름이나 아이디', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
  const name = h('input', { class: 'inp', maxlength: 40, 'aria-label': '단체방 이름', placeholder: group ? '단톡방 이름' : '단체방 이름 (비워 두면 친구 이름)', hidden: !group });
  const secret = h('input', { type: 'checkbox' }), secretRow = h('label', { class: 'talk-row' }, h('span', { class: 'talk-row__t' }, h('b', {}, '🔒 비밀 대화'), h('small', {}, '서버도 내용을 볼 수 없어요')), secret);
  const list = h('ul', { class: 'talk-list talk-people' });
  const go = actBtn('친구를 골라 주세요', 'btn--block', async () => {
    const ids = [...picked];
    if (group) {
      const room = await c.openGroup(name.value.trim(), ids); m.close();
      const [x, r] = await Promise.all([import('./room-more.ts'), c.seen(room), new Promise((ok) => { addEventListener('hashchange', ok, { once: true }); location.hash = roomHref(room); })]); // 화면이 바뀐 뒤에 연다. 팝업은 화면이 바뀌면 닫힌다
      if (r) x.openInviteLink(c, r); return; // 바로 사람을 부를 수 있게
    }
    if (ids.length === 1) await befriend(c, ids[0]!);
    if (secret.checked) await c.ensureCrypt();
    const room = secret.checked ? await c.create(secretRoom(ids.length > 1 ? name.value : '', ids, c.session.userId)) : ids.length === 1 ? await c.openDm(ids[0]!) : await c.openGroup(name.value.trim() || [c.me.name, ...ids.map((id) => all.find((x) => x.id === id)?.name ?? shortId(id, c.session.userId))].join(', ').slice(0, 40), ids);
    m.close(); location.hash = roomHref(room);
  });
  const update = () => { if (group) { go.disabled = !name.value.trim(); go.textContent = tr('단톡방 만들기'); return; } go.disabled = !picked.size; name.hidden = picked.size < 2; go.textContent = tr(picked.size > 1 ? `${picked.size}명과 단체 대화 시작` : picked.size ? '대화 시작' : '친구를 골라 주세요'); };
  let found: { v: string; id: string | null } | null = null, wait = 0; // 새로 정한 아이디는 서버에 물어봐야 안다
  const draw = () => {
    const v = q.value.trim().toLowerCase(), rows = all.filter((x) => !v || x.name.toLowerCase().includes(v) || x.id.includes(v) || shortId(x.id, c.session.userId).includes(v));
    const typed = found?.v === v ? found.id : v && !isNick(v.replace(/^@/, '')) ? fullId(v, c.session.userId) : null; // 목록에 없는 아이디도 바로 고를 수 있다
    if (typed && typed !== c.session.userId && !all.some((x) => x.id === typed)) rows.push({ id: typed, name: shortId(typed, c.session.userId) });
    set(list, ...rows.slice(0, 200).map((x) => {
      const box = h('input', { type: 'checkbox', checked: picked.has(x.id) });
      box.addEventListener('change', () => { if (box.checked) picked.add(x.id); else picked.delete(x.id); update(); });
      return h('li', {}, h('label', { class: 'talk-row' }, avatar(x.name, x.avatar, x.id), h('span', { class: 'talk-row__t' }, h('b', {}, raw(x.name)), h('small', {}, raw(shortId(x.id, c.session.userId)))), box));
    }), rows.length ? null : h('li', { class: 'empty' }, '찾는 친구가 없어요. 아이디를 모두 넣으면 바로 부를 수 있어요.'));
  };
  q.addEventListener('input', () => { draw(); clearTimeout(wait); const v = q.value.trim().toLowerCase(); if (isNick(v.replace(/^@/, ''))) wait = window.setTimeout(() => void findId(c, v).then((id) => { found = { v, id }; if (q.value.trim().toLowerCase() === v) draw(); }), 400); });
  name.addEventListener('input', update);
  const m = openModal(h('section', { class: 'sheet talk-ask talk-pick' }, ...(group ? [h('h2', {}, '단톡방 만들기'), name, h('p', { class: 'muted' }, '친구를 고르거나, 먼저 만든 뒤 링크로 불러도 돼요.'), q, list, go] : [h('h2', {}, '새 대화'), q, list, name, secretRow, go])), { label: group ? '단톡방 만들기' : '새 대화' });
  draw(); update();
}

/** 아이디로 친구 추가 */
export function openAddFriend(c: MatrixClient, preset = '') {
  const input = h('input', { class: 'inp', 'aria-label': '친구 아이디', placeholder: '친구 아이디', autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false', required: true, value: preset });
  const find = async (then: (id: string) => Promise<unknown>) => {
    const id = await findId(c, input.value);
    if (!id || id === c.session.userId) { toast('친구 아이디를 다시 확인해 주세요.', 'err'); return; }
    await befriend(c, id); await then(id); m.close();
  };
  const add = actBtn('친구 추가', 'btn--block', () => find(async () => toast('친구로 추가했어요')));
  const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '친구 추가'), input, add,
    actBtn('추가하고 바로 대화', 'btn--ghost btn--block', () => find(async (id) => { location.hash = roomHref(await c.openDm(id)); }))), { label: '친구 추가' });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) add.click(); });
}
