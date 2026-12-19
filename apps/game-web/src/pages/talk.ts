import { fmtNum, h, set, toast, withBusy } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { shrink } from '../ui/image.ts';
import { openModal } from '../ui/modal.ts';
import { actBtn, avatar, client, end, jpegBlob, message, paint, roomHref, talkPage, time } from '../talk/session.ts';
import { fullId, isChat, lastTs, others, roomTitle, twins, type MatrixClient, type Room } from '../talk/matrix.ts';

/** 1:1 대화면 상대의 프로필 사진, 단체방이면 없음 */
function face(r: Room, me: string) { const o = others(r, me); return !r.title && o.length === 1 ? r.members[o[0]!]!.avatar : undefined; }

function inviteRow(c: MatrixClient, r: Room) {
  const name = roomTitle(r, c.session.userId);
  return h('li', { class: 'talk-row' }, avatar(name, face(r, c.session.userId)), h('span', { class: 'talk-row__t' }, h('b', {}, name), h('small', {}, '대화에 초대했어요')),
    actBtn('수락', 'btn--sm', () => c.join(r.id)), actBtn('거절', 'btn--sm btn--ghost', () => c.leave(r.id)));
}

export function talkListPage(): Page {
  // shortcut: 불러온 글에서만 찾는다(방마다 최근 50개 + 더 본 대화). 오래된 글까지 찾아야 하면 서버 검색(/search)을 붙인다
  const find = h('input', { class: 'inp talk-find', type: 'search', 'aria-label': '대화방 이름·최근 대화 찾기', placeholder: '대화방 이름·최근 대화 찾기', autocomplete: 'off' });
  find.addEventListener('input', paint);
  const searchHint = h('p', { class: 'muted talk-search-hint' }, '불러온 최근 대화에서 검색해요.');
  const box = h('div', {});
  let selected: 'all' | 'unread' | 'groups' = 'all';
  const filters = h('nav', { class: 'talk-filters', 'aria-label': '대화 필터' });
  const filterButton = (label: string, filter: typeof selected) => {
    const button = h('button', { type: 'button', class: 'talk-filter', 'aria-pressed': String(selected === filter) }, label);
    button.addEventListener('click', () => { selected = filter; paint(); filters.querySelector<HTMLButtonElement>(`button[data-filter="${filter}"]`)?.focus(); });
    button.dataset.filter = filter;
    return button;
  };
  return talkPage('채팅', (c) => {
    const me = c.session.userId, all = (r: Room) => twins(c.rooms, r, me), ts = (r: Room) => Math.max(...all(r).map(lastTs));
    const rooms = [...c.rooms.values()].filter((r) => isChat(r) && all(r)[0] === r).sort((a, b) => Number(b.invite) - Number(a.invite) || Number(b.fav) - Number(a.fav) || ts(b) - ts(a));
    if (!rooms.length) return [h('section', { class: 'empty-state' }, h('p', { class: 'empty-state__title' }, '아직 대화가 없어요'), h('p', {}, '친구 화면에서 첫 대화를 시작해 보세요.'), h('a', { class: 'btn', href: '#/friends' }, '친구 찾기'))];
    const q = find.value.trim().toLowerCase();
    set(filters, filterButton('전체', 'all'), filterButton('읽지 않음', 'unread'), filterButton('단체', 'groups'));
    const rows = rooms.map((r) => {
      if (selected === 'unread' && !r.invite && !all(r).some((x) => x.unread > 0)) return null;
      if (selected === 'groups' && !r.title && others(r, me).length < 2) return null;
      const name = roomTitle(r, me), msgs = all(r).flatMap((x) => x.msgs).sort((a, b) => a.ts - b.ts);
      const hit = q ? msgs.filter((m) => !m.deleted && m.body.toLowerCase().includes(q)).at(-1) : undefined;
      if (q && !hit && !name.toLowerCase().includes(q)) return null;
      if (r.invite) return inviteRow(c, r);
      const last = hit ?? msgs.at(-1), unread = all(r).reduce((s, x) => s + x.unread, 0);
      return h('li', {}, h('a', { class: 'talk-row', href: roomHref(r.id) }, avatar(name, face(r, me)),
        h('span', { class: 'talk-row__t' }, h('b', {}, `${r.fav ? '📌 ' : ''}${name}${c.muted.has(r.id) ? ' 🔕' : ''}`), h('small', {}, last?.body ?? '새 대화')),
        h('span', { class: 'talk-row__m num' }, time(last?.ts ?? 0), unread ? h('i', { 'aria-label': `안 읽은 메시지 ${unread}개` }, unread > 99 ? '99+' : fmtNum(unread)) : null)));
    }).filter((x) => x !== null);
    set(box, rows.length ? h('ul', { class: 'sheet talk-list' }, ...rows) : h('p', { class: 'empty', role: 'status' }, selected === 'unread' && !q ? '읽지 않은 대화가 없어요.' : selected === 'groups' && !q ? '단체 대화가 없어요.' : '찾는 대화가 없어요.'));
    return [find, searchHint, filters, box];
  });
}

function openProfile(c: MatrixClient) {
  const name = h('input', { class: 'inp', maxlength: 30, required: true, value: c.me.name });
  const save = h('button', { class: 'btn btn--block', type: 'submit' }, '저장');
  const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true });
  const face = h('div', { class: 'talk-face' }, avatar(c.me.name, c.me.avatar));
  const pick = h('button', { class: 'btn btn--ghost', type: 'button' }, '사진 바꾸기');
  pick.addEventListener('click', () => file.click());
  file.addEventListener('change', () => {
    const f = file.files?.[0]; file.value = ''; if (!f) return;
    void withBusy(pick, async () => {
      let url: string; try { url = await shrink(f); } catch { toast('JPG·PNG·WEBP 사진만 15MB까지 쓸 수 있어요.', 'err'); return; }
      try { await c.setAvatar(jpegBlob(url)); set(face, avatar(c.me.name, c.me.avatar)); toast('프로필 사진을 바꿨어요'); } catch (e) { toast(message(e), 'err'); }
    });
  });
  const form = h('form', { class: 'sheet talk-ask' }, h('h2', {}, '내 프로필'), face, pick, file, h('label', { class: 'field' }, '이름', name), save);
  const m = openModal(form, { label: '내 프로필' });
  form.addEventListener('submit', (ev) => {
    ev.preventDefault(); const v = name.value.trim(); if (!v) return;
    void withBusy(save, async () => { try { await c.setName(v); m.close(); toast('이름을 바꿨어요'); } catch (e) { toast(message(e), 'err'); } });
  });
}

export function friendsPage(): Page {
  const open = (c: MatrixClient, id: string) => async () => { location.hash = roomHref(await c.openDm(id)); };
  const input = h('input', { class: 'inp', 'aria-label': '친구 아이디', placeholder: '친구 아이디', autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false', required: true });
  const btn = h('button', { class: 'btn', type: 'submit' }, '대화하기');
  const form = h('form', { class: 'talk-add' }, input, btn);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const c = client, id = c && fullId(input.value, c.session.userId);
    if (!c || !id || id === c.session.userId) { toast('친구 아이디를 다시 확인해 주세요.', 'err'); return; }
    void withBusy(btn, async () => { try { await open(c, id)(); } catch (e) { toast(message(e), 'err'); } });
  });
  const gName = h('input', { class: 'inp', 'aria-label': '단체방 이름', placeholder: '단체방 이름', maxlength: 40, required: true });
  const gIds = h('input', { class: 'inp', 'aria-label': '초대할 친구 아이디들', placeholder: '친구 아이디 (쉼표로 구분)', autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false', required: true });
  const gBtn = h('button', { class: 'btn btn--block', type: 'submit' }, '단체방 만들기');
  const group = h('form', { class: 'sheet talk-group' }, h('div', { class: 'sheet__head' }, h('h2', {}, '단체방')), gName, gIds, gBtn);
  group.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const c = client, name = gName.value.trim(); if (!c) return;
    const ids = [...new Set(gIds.value.split(/[\s,]+/).filter(Boolean).map((x) => fullId(x, c.session.userId)))];
    if (!name || !ids.length || ids.some((x) => !x || x === c.session.userId)) { toast('방 이름과 친구 아이디를 다시 확인해 주세요.', 'err'); return; }
    void withBusy(gBtn, async () => { try { location.hash = roomHref(await c.openGroup(name, ids as string[])); } catch (e) { toast(message(e), 'err'); } });
  });
  const meBox = h('section', { class: 'sheet' }), list = h('section', { class: 'sheet' });
  const add = h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '새 대화')), form);
  return talkPage('친구', (c) => {
    const me = c.session.userId, friends = new Map<string, { name: string; avatar?: string }>();
    for (const r of c.rooms.values()) if (!r.invite) for (const id of others(r, me)) friends.set(id, r.members[id]!);
    const canAsk = 'Notification' in window && Notification.permission === 'default';
    set(meBox, h('div', { class: 'talk-row' }, avatar(c.me.name, c.me.avatar), h('span', { class: 'talk-row__t' }, h('b', {}, c.me.name), h('small', {}, me))),
      h('div', { class: 'talk-mine' }, actBtn('프로필', 'btn--sm btn--ghost', async () => openProfile(c)),
        canAsk ? actBtn('알림 켜기', 'btn--sm btn--ghost', async () => { toast(await Notification.requestPermission() === 'granted' ? '앱이 열려 있을 때 새 메시지를 알려 드려요.' : '알림이 꺼져 있어요. 브라우저 설정에서 켤 수 있어요.'); paint(); }) : null,
        actBtn('로그아웃', 'btn--sm btn--ghost', async () => { await c.logout().catch(() => {}); end(); })));
    set(list, h('div', { class: 'sheet__head' }, h('h2', {}, `대화한 친구 ${friends.size}`)),
      friends.size ? h('ul', { class: 'talk-list' }, ...[...friends].sort((a, b) => a[1].name.localeCompare(b[1].name, 'ko')).map(([id, f]) => {
        const b = actBtn('', '', open(c, id)); b.className = 'talk-row';
        b.append(avatar(f.name, f.avatar), h('span', { class: 'talk-row__t' }, h('b', {}, f.name), h('small', {}, id)));
        return h('li', {}, b);
      })) : h('p', { class: 'muted' }, '대화를 시작하면 여기에 보여요.'));
    return [meBox, add, group, list];
  });
}
