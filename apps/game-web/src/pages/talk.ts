import '../talk/list-menu.css';
import { markedUnread, roomFolders, roomHidden, roomTags } from '../talk/list-settings.ts';
import { fmtNum, h, set, toast, withBusy, raw } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { qrImg } from '../ui/qr.ts';
import { shrink } from '../ui/image.ts';
import { friendList } from '../talk/kit/contacts.ts';
import { befriend, blockedOf, friendsOf, setBlocked } from '../talk/friends.ts';
import { emptyProfile, PROFILE2, setBirthday } from '../talk/kit/profile2.ts';
import { publicStatus } from '../talk/profile-extra-data.ts';
import { openPerson } from '../talk/people.ts';
import { openModal } from '../ui/modal.ts';
import { actBtn, avatar, client, end, jpegBlob, message, paint, roomHref, talkPage, time } from '../talk/session.ts';
import { fullId, isChat, isSpace, kindOf, lastTs, others, roomTitle, stateOf, twins, type MatrixClient, type Room } from '../talk/matrix.ts';

/** 방 사진. 없으면 1:1 대화 상대의 프로필 사진 */
function face(r: Room, me: string) { const own = stateOf(r, 'm.room.avatar').url; if (typeof own === 'string' && own) return own; const o = others(r, me); return !r.title && o.length === 1 ? r.members[o[0]!]!.avatar : undefined; }

function inviteRow(c: MatrixClient, r: Room) {
  const name = roomTitle(r, c.session.userId);
  return h('li', { class: 'talk-row' }, avatar(name, face(r, c.session.userId)), h('span', { class: 'talk-row__t' }, h('b', {}, raw(name)), h('small', {}, '대화에 초대했어요')),
    actBtn('수락', 'btn--sm', () => c.join(r.id)), actBtn('거절', 'btn--sm btn--ghost', () => c.leave(r.id)));
}

export function talkListPage(): Page {
  // shortcut: 불러온 글에서만 찾는다(방마다 최근 50개 + 더 본 대화). 오래된 글까지 찾아야 하면 서버 검색(/search)을 붙인다
  const find = h('input', { class: 'inp talk-find', type: 'search', 'aria-label': '대화방 이름·최근 대화 찾기', placeholder: '대화방 이름·최근 대화 찾기', autocomplete: 'off' });
  find.addEventListener('input', paint);
  const searchHint = h('p', { class: 'muted talk-search-hint' }, '불러온 최근 대화에서 검색해요.');
  const box = h('div', {});
  let selected: 'all' | 'unread' | 'groups' | 'hidden' = 'all';
  let folder = '';
  const folderSelect = h('select', { class: 'inp talk-folder-select', 'aria-label': '대화 폴더별 보기' });
  folderSelect.addEventListener('change', () => { folder = folderSelect.value; paint(); });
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
    set(filters, filterButton('전체', 'all'), filterButton('읽지 않음', 'unread'), filterButton('단체', 'groups'), filterButton('숨긴 대화방', 'hidden'));
    const available = roomFolders([...c.rooms.values()].filter((r) => isChat(r) && !r.encrypted && !roomHidden(c, r)));
    if (!available.includes(folder)) folder = '';
    set(folderSelect, h('option', { value: '' }, '모든 폴더'), ...available.map((x) => h('option', { value: x }, x)));
    folderSelect.value = folder; folderSelect.hidden = selected === 'hidden';
    const rows = rooms.map((r) => {
      if (roomHidden(c, r) !== (selected === 'hidden')) return null;
      if (selected !== 'hidden' && folder && !all(r).some((x) => roomTags(x)['u.' + folder])) return null;
      if (selected === 'unread' && !r.invite && !all(r).some((x) => x.unread > 0 || markedUnread(x))) return null;
      if (selected === 'groups' && !r.title && others(r, me).length < 2) return null;
      const name = roomTitle(r, me), msgs = all(r).flatMap((x) => x.msgs).sort((a, b) => a.ts - b.ts);
      const hit = q ? msgs.filter((m) => !m.deleted && m.body.toLowerCase().includes(q)).at(-1) : undefined;
      if (q && !hit && !name.toLowerCase().includes(q)) return null;
      if (r.invite) return inviteRow(c, r);
      const last = hit ?? msgs.at(-1), unread = all(r).reduce((s, x) => s + x.unread, 0), marked = all(r).some(markedUnread);
      return h('li', { class: 'talk-list-entry' }, h('a', { class: 'talk-row', href: roomHref(r.id) }, avatar(name, face(r, me)),
        h('span', { class: 'talk-row__t' }, h('b', {}, raw(`${r.fav ? '📌 ' : ''}${name}${c.muted.has(r.id) ? ' 🔕' : ''}`)), h('small', {}, last && !last.deleted ? raw(last.body) : last?.body ?? '새 대화')),
        h('span', { class: 'talk-row__m num' }, time(last?.ts ?? 0), unread ? h('i', { 'aria-label': `안 읽은 메시지 ${unread}개` }, unread > 99 ? '99+' : fmtNum(unread)) : marked ? h('i', { 'aria-label': '안 읽음으로 표시됨' }, '●') : null)),
        !r.encrypted ? actBtn('정리', 'btn--ghost talk-list-organize', async () => { const { openListMenu } = await import('../talk/list-menu.ts'); openListMenu(c, r); }) : null);
    }).filter((x) => x !== null);
    set(box, rows.length ? h('ul', { class: 'sheet talk-list' }, ...rows) : h('p', { class: 'empty', role: 'status' }, selected === 'unread' && !q ? '읽지 않은 대화가 없어요.' : selected === 'groups' && !q ? '단체 대화가 없어요.' : '찾는 대화가 없어요.'));
    return [find, searchHint, filters, folderSelect, box];
  });
}

function openProfile(c: MatrixClient) {
  const name = h('input', { class: 'inp', maxlength: 30, required: true, value: c.me.name });
  const prof = (c.account.get(PROFILE2) ?? {}) as { birthday?: { y?: number; m: number; d: number } }, bd = prof.birthday, was = bd?.y ? `${bd.y}-${String(bd.m).padStart(2, '0')}-${String(bd.d).padStart(2, '0')}` : '';
  const birth = h('input', { class: 'inp', type: 'date', min: '1900-01-01', max: new Date().toISOString().slice(0, 10), value: was });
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
  const form = h('form', { class: 'sheet talk-ask' }, h('h2', {}, '내 프로필'), face, pick, file, h('label', { class: 'field' }, '이름', name), actBtn('상태·링크·생일 공개 설정', 'btn--ghost btn--block', async () => { m.close(); await (await import('../talk/profile-extra.ts')).editProfileExtra(c); }), h('label', { class: 'field' }, '생년월일 (나만 보여요. 동네 장터에서 나이를 확인할 때만 써요)', birth), save);
  const m = openModal(form, { label: '내 프로필' });
  form.addEventListener('submit', (ev) => {
    ev.preventDefault(); const v = name.value.trim(); if (!v) return;
    void withBusy(save, async () => { try { if (v !== c.me.name) await c.setName(v);
      if (birth.value && birth.value !== was) { const [y, mo, d] = birth.value.split('-').map(Number); await c.setAccount(PROFILE2, { ...prof, birthday: setBirthday(emptyProfile(), mo!, d!, y).birthday }); }
      m.close(); toast('프로필을 저장했어요'); } catch (e) { toast(message(e), 'err'); } });
  });
}

export function friendsPage(): Page {
  const open = (c: MatrixClient, id: string) => async () => { location.hash = roomHref(await c.openDm(id)); };
  const input = h('input', { class: 'inp', 'aria-label': '친구 아이디', placeholder: '친구 아이디', autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false', required: true, value: (new URLSearchParams(location.hash.split('?')[1] ?? '').get('add') ?? '').slice(0, 255) }); // 친구가 보낸 링크로 들어오면 아이디를 채운다
  const btn = h('button', { class: 'btn', type: 'submit' }, '대화하기');
  const form = h('form', { class: 'talk-add' }, input, btn);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    const c = client, id = c && fullId(input.value, c.session.userId);
    if (!c || !id || id === c.session.userId) { toast('친구 아이디를 다시 확인해 주세요.', 'err'); return; }
    void withBusy(btn, async () => { try { await befriend(c, id); await open(c, id)(); } catch (e) { toast(message(e), 'err'); } });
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
  const search = h('input', { class: 'inp', type: 'search', 'aria-label': '친구 찾기', placeholder: '이름이나 아이디로 찾기', autocomplete: 'off' }), people = h('div', {});
  const meBox = h('section', { class: 'sheet' }), list = h('section', { class: 'sheet' }, search, people);
  const add = h('section', { class: 'sheet' }, h('div', { class: 'sheet__head' }, h('h2', {}, '친구 추가·새 대화')), form);
  const page = talkPage('친구', (c) => {
    const me = c.session.userId, friends = new Map<string, { name: string; avatar?: string }>();
    for (const r of c.rooms.values()) if (!r.invite) for (const id of others(r, me)) friends.set(id, r.members[id]!);
    const canAsk = 'Notification' in window && Notification.permission === 'default';
    const status = publicStatus(c.me.extra, c.me.status ?? '');
    set(meBox, h('div', { class: 'talk-row' }, avatar(c.me.name, c.me.avatar), h('span', { class: 'talk-row__t' }, h('b', {}, raw(c.me.name)), status ? h('small', {}, raw(status)) : null, h('small', {}, me))),
      h('div', { class: 'talk-mine' }, actBtn('프로필', 'btn--sm btn--ghost', async () => openProfile(c)),
        actBtn('이번 달 생일 친구', 'btn--sm btn--ghost', async () => (await import('../talk/profile-extra.ts')).birthdayFriends(c)),
        actBtn('내 아이디 보내기', 'btn--sm btn--ghost', async () => {
          const url = `${location.origin}${location.pathname}#/friends?add=${encodeURIComponent(me)}`;
          const send = actBtn('주소 보내기', 'btn--block', async () => { try { if (navigator.share) await navigator.share({ text: `까까바톡에서 친구해요! ${url}` }); else { await navigator.clipboard.writeText(url); toast('친구 추가 주소를 복사했어요'); } } catch { /* 공유 창을 닫은 것 */ } });
          openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '내 친구 추가 QR'), qrImg(url, '내 친구 추가 QR 코드'), h('p', { class: 'muted' }, '친구가 휴대폰 카메라로 찍으면 내 아이디가 채워져요.'), send), { label: '내 친구 추가 QR' });
        }),
        canAsk ? actBtn('알림 켜기', 'btn--sm btn--ghost', async () => { toast(await Notification.requestPermission() === 'granted' ? '앱이 열려 있을 때 새 메시지를 알려 드려요.' : '알림이 꺼져 있어요. 브라우저 설정에서 켤 수 있어요.'); paint(); }) : null,
        actBtn('PIN 잠금', 'btn--sm btn--ghost', async () => (await import('../talk/pin.ts')).openPinSetup(c.session, paint)),
        actBtn('언어/Language', 'btn--sm btn--ghost', async () => (await import('../talk/lang-ui.ts')).openLang()),
        actBtn('로그아웃', 'btn--sm btn--ghost', async () => { await c.logout().catch(() => {}); end(); })));
    const data = friendsOf(c), blocked = blockedOf(c), names = new Map([...friends].map(([id, f]) => [id, f.name]));
    const row = (id: string, name: string, small: string) => {
      const b = h('button', { type: 'button', class: 'talk-row btn', onclick: () => openPerson(c, id, names.get(id) ?? name, friends.get(id)?.avatar) }, avatar(name, friends.get(id)?.avatar), h('span', { class: 'talk-row__t' }, h('b', {}, raw(name)), h('small', {}, small)));
      b.className = 'talk-row'; return h('li', {}, b);
    };
    const drawList = () => {
      const q = search.value.trim(), mine = friendList(data, names, blocked, q);
      const met = [...friends].filter(([id, f]) => !data.friends[id] && !blocked.includes(id) && (!q || f.name.toLowerCase().includes(q.toLowerCase()) || id.includes(q.toLowerCase()))).sort((a, b) => a[1].name.localeCompare(b[1].name, 'ko'));
      const hidden = Object.entries(data.friends).filter(([id, f]) => f.hidden && !blocked.includes(id));
      set(people, h('h3', {}, `친구 ${mine.length}`), mine.length ? h('ul', { class: 'talk-list' }, ...mine.map((f) => row(f.id, f.name, `${f.fav ? '★ ' : ''}${f.id}`))) : h('p', { class: 'muted' }, q ? '찾는 친구가 없어요.' : '아이디로 친구를 추가해 보세요.'),
        met.length ? h('h3', {}, `대화한 사람 ${met.length}`) : null, met.length ? h('ul', { class: 'talk-list' }, ...met.map(([id, f]) => row(id, f.name, id))) : null,
        hidden.length ? h('details', {}, h('summary', {}, `숨긴 친구 ${hidden.length}`), h('ul', { class: 'talk-list' }, ...hidden.map(([id, f]) => row(id, f.name ?? names.get(id) ?? id, id)))) : null,
        blocked.length ? h('details', {}, h('summary', {}, `차단한 사람 ${blocked.length}`), h('ul', { class: 'talk-list' }, ...blocked.map((id) => h('li', { class: 'talk-row' }, h('span', { class: 'talk-row__t' }, h('b', {}, id)), actBtn('차단 풀기', 'btn--sm btn--ghost', async () => { await setBlocked(c, id, false); toast('차단을 풀었어요'); }))))) : null);
    };
    search.oninput = drawList; drawList();
    const club = (r: Room) => /^(board|market)$/.test(kindOf(r));
    const invited = (f: (r: Room) => boolean) => { const n = [...c.rooms.values()].filter((r) => r.invite && f(r)).length; return n ? ` 초대 ${n}` : ''; };
    const nav = h('nav', { class: 'talk-mine talk-nav', 'aria-label': '커뮤니티 바로가기' }, h('a', { class: 'btn btn--sm btn--ghost', href: '#/club' }, `커뮤니티${invited((r) => isSpace(r) || club(r))}`), h('a', { class: 'btn btn--sm btn--ghost', href: '#/story' }, `스토리${invited((r) => !isSpace(r) && !isChat(r) && !club(r))}`), h('a', { class: 'btn btn--sm btn--ghost', href: '#/calendar' }, '달력'));
    return [meBox, nav, list, add, group];
  });
  const timer = setInterval(() => { if (!document.hidden) paint(); }, 30000);
  return { ...page, dispose: () => { clearInterval(timer); page.dispose?.(); } };
}
