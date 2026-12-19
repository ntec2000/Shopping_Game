import '../talk/list-menu.css';
import { markedUnread, roomFolders, roomHidden, roomTags } from '../talk/list-settings.ts';
import { fmtNum, h, set, toast, withBusy, raw } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { qrImg } from '../ui/qr.ts';
import { shrink } from '../ui/image.ts';
import { friendList } from '../talk/kit/contacts.ts';
import { blockedOf, friendsOf, setBlocked } from '../talk/friends.ts';
import { emptyProfile, PROFILE2, setBirthday } from '../talk/kit/profile2.ts';
import { publicStatus } from '../talk/profile-extra-data.ts';
import { openPerson } from '../talk/people.ts';
import { openModal } from '../ui/modal.ts';
import { actBtn, avatar, client, draftKeyOf, end, jpegBlob, message, paint, roomHref, shortId, talkPage, time } from '../talk/session.ts';
import { icCalendar, icGear, icMore, icPeople, icPlus, icQr, icStory, icUserPlus, iconBtn, menuGroup, menuRow } from '../talk/menu-ui.ts';
import { icUser } from '../ui/icons.ts';
import { openAddFriend, openNewChat } from '../talk/new-chat.ts';
import { isChat, isSpace, kindOf, lastTs, others, roomTitle, stateOf, twins, type MatrixClient, type Msg, type Room } from '../talk/matrix.ts';

/** 방 사진. 없으면 1:1 대화 상대의 프로필 사진 */
function face(r: Room, me: string) { const own = stateOf(r, 'm.room.avatar').url; if (typeof own === 'string' && own) return own; const o = others(r, me); return !r.title && o.length === 1 ? r.members[o[0]!]!.avatar : undefined; }

/** 방 얼굴: 사진이 없는 단체방은 사람 얼굴을 모아 보여 준다 */
function roomFace(r: Room, me: string, unread = 0) {
  const name = roomTitle(r, me), own = face(r, me), o = others(r, me);
  const pic = !own && o.length > 1 ? h('span', { class: 'talk-faces', 'data-n': Math.min(o.length, 4), 'aria-hidden': 'true' }, ...o.slice(0, 4).map((id) => avatar(r.members[id]!.name, r.members[id]!.avatar, id))) : avatar(name, own, !r.title && o[0] ? o[0] : r.id);
  return h('span', { class: unread ? 'talk-bite' : 'talk-whole' }, pic, unread > 0 ? h('i', { class: 'num', 'aria-label': `안 읽은 메시지 ${unread}개` }, unread > 99 ? '99+' : fmtNum(unread)) : unread ? h('i', { 'aria-label': '안 읽음으로 표시됨' }, '') : null);
}
/** 목록에 보여 줄 한 줄: 입력 중 → 쓰다 만 글 → 마지막 글 */
function preview(c: MatrixClient, rooms: readonly Room[], last?: Msg): HTMLElement {
  const me = c.session.userId, r = rooms[0]!;
  for (const x of rooms) { const t = x.mine.get('m.typing') as { user_ids?: string[]; at?: number } | undefined, who = Date.now() - (t?.at ?? 0) < 10_000 ? t?.user_ids?.find((u) => u !== me) : undefined; if (who) return h('small', { class: 'is-live' }, r.title ? `${x.members[who]?.name ?? ''} 입력 중` : '입력 중'); }
  let draft = ''; try { draft = sessionStorage.getItem(draftKeyOf(me, r.id)) ?? ''; } catch { /* 저장소를 쓸 수 없는 환경 */ }
  if (draft.trim()) return h('small', {}, h('em', {}, '쓰던 글'), raw(` ${draft.trim().slice(0, 80)}`));
  if (!last) return h('small', {}, '새 대화');
  if (last.deleted) return h('small', {}, last.body);
  const who = last.sender === me ? '' : others(r, me).length > 1 ? `${r.members[last.sender]?.name ?? ''}: ` : '';
  return h('small', {}, raw(who + last.body.slice(0, 120)));
}

function inviteRow(c: MatrixClient, r: Room) {
  const name = roomTitle(r, c.session.userId);
  return h('li', { class: 'talk-row talk-invite' }, roomFace(r, c.session.userId), h('span', { class: 'talk-row__t' }, h('b', {}, raw(name)), h('small', {}, '대화에 초대했어요')),
    actBtn('수락', 'btn--sm', () => c.join(r.id)), actBtn('거절', 'btn--sm btn--ghost', () => c.leave(r.id)));
}

export function talkListPage(): Page {
  // shortcut: 불러온 글에서만 찾는다(방마다 최근 50개 + 더 본 대화). 오래된 글까지 찾아야 하면 서버 검색(/search)을 붙인다
  const find = h('input', { class: 'inp talk-find', type: 'search', 'aria-label': '대화방 이름·최근 대화 찾기', placeholder: '대화방 이름·최근 대화 찾기', autocomplete: 'off' });
  find.addEventListener('input', paint);
  const top = h('div', { class: 'talk-top' }, find, iconBtn(icPlus, '새 대화', () => { if (client) openNewChat(client); }));
  const box = h('div', {});
  let selected = 'all'; // all·unread·groups·hidden 또는 'f:폴더 이름'
  const filters = h('nav', { class: 'talk-filters', 'aria-label': '대화 필터' });
  const filterButton = (label: string | Node, filter: string) => {
    const button = h('button', { type: 'button', class: 'talk-filter', 'aria-pressed': String(selected === filter) }, label);
    button.addEventListener('click', () => { selected = filter; paint(); [...filters.children].find((x) => (x as HTMLElement).dataset.filter === filter)?.dispatchEvent(new CustomEvent('kkb-focus')); });
    button.addEventListener('kkb-focus', () => button.focus());
    button.dataset.filter = filter;
    return button;
  };
  return talkPage('채팅', (c) => {
    const me = c.session.userId, all = (r: Room) => twins(c.rooms, r, me), ts = (r: Room) => Math.max(...all(r).map(lastTs));
    const rooms = [...c.rooms.values()].filter((r) => isChat(r) && all(r)[0] === r).sort((a, b) => Number(b.invite) - Number(a.invite) || Number(b.fav) - Number(a.fav) || ts(b) - ts(a));
    if (!rooms.length) return [h('section', { class: 'empty-state' }, h('p', { class: 'empty-state__title' }, '아직 대화가 없어요'), h('p', {}, '친구를 골라 첫 대화를 시작해 보세요.'), actBtn('새 대화 시작', '', async () => openNewChat(c)))];
    const q = find.value.trim().toLowerCase();
    const folders = roomFolders([...c.rooms.values()].filter((r) => isChat(r) && !r.encrypted && !roomHidden(c, r))), hides = rooms.some((r) => roomHidden(c, r));
    if (selected.startsWith('f:') ? !folders.includes(selected.slice(2)) : selected === 'hidden' && !hides) selected = 'all';
    const left = filters.scrollLeft;
    set(filters, filterButton('전체', 'all'), filterButton('안 읽음', 'unread'), filterButton('단체', 'groups'), ...folders.map((x) => filterButton(raw(x), `f:${x}`)), hides ? filterButton('숨긴 대화방', 'hidden') : null);
    filters.scrollLeft = left;
    const rows = rooms.map((r) => {
      const unread = all(r).reduce((s, x) => s + x.unread, 0), marked = all(r).some(markedUnread);
      if (roomHidden(c, r) !== (selected === 'hidden')) return null;
      if (selected.startsWith('f:') && !all(r).some((x) => roomTags(x)['u.' + selected.slice(2)])) return null;
      if (selected === 'unread' && !r.invite && !unread && !marked) return null;
      if (selected === 'groups' && !r.title && others(r, me).length < 2) return null;
      const name = roomTitle(r, me), msgs = all(r).flatMap((x) => x.msgs).sort((a, b) => a.ts - b.ts);
      const hit = q ? msgs.filter((m) => !m.deleted && m.body.toLowerCase().includes(q)).at(-1) : undefined;
      if (q && !hit && !name.toLowerCase().includes(q)) return null;
      if (r.invite) return inviteRow(c, r);
      const last = hit ?? msgs.at(-1), count = others(r, me).length + 1;
      const menu = async () => { const { openListMenu } = await import('../talk/list-menu.ts'); openListMenu(c, r); };
      const row = h('li', { class: `talk-list-entry${unread || marked ? ' is-new' : ''}` }, h('a', { class: 'talk-row', href: roomHref(r.id) }, roomFace(r, me, unread || (marked ? -1 : 0)),
        h('span', { class: 'talk-row__t' }, h('b', {}, h('span', {}, raw(name)), count > 2 ? h('span', { class: 'talk-count num' }, count) : null, r.fav ? h('span', { class: 'talk-flag', role: 'img', 'aria-label': '위에 고정됨' }, raw('📌')) : null, c.muted.has(r.id) ? h('span', { class: 'talk-flag', role: 'img', 'aria-label': '알림 꺼짐' }, raw('🔕')) : null), hit ? h('small', {}, raw(hit.body)) : preview(c, all(r), last)),
        h('span', { class: 'talk-row__m num' }, time(last?.ts ?? 0))),
        !r.encrypted ? iconBtn(icMore, `${name} 정리`, menu) : null);
      if (!r.encrypted) row.addEventListener('contextmenu', (e) => { e.preventDefault(); void menu(); }); // 길게 누르기·오른쪽 단추
      return row;
    }).filter((x) => x !== null);
    set(box, rows.length ? h('ul', { class: 'talk-list talk-rooms' }, ...rows) : h('p', { class: 'empty', role: 'status' }, selected === 'unread' && !q ? '읽지 않은 대화가 없어요.' : selected === 'groups' && !q ? '단체 대화가 없어요.' : '찾는 대화가 없어요.'));
    return [top, filters, box];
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

/** 내 계정 설정을 한곳에 */
function openSettings(c: MatrixClient) {
  const canAsk = 'Notification' in window && Notification.permission === 'default';
  const go = (fn: () => Promise<unknown>) => async () => { m.close(); await fn(); };
  const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '설정'),
    menuGroup('내 계정', menuRow('내 프로필', go(async () => openProfile(c))), menuRow('상태·링크·생일 공개 설정', go(async () => (await import('../talk/profile-extra.ts')).editProfileExtra(c)))),
    menuGroup('알림과 잠금',
      canAsk ? menuRow('알림 켜기', go(async () => { toast(await Notification.requestPermission() === 'granted' ? '앱이 열려 있을 때 새 메시지를 알려 드려요.' : '알림이 꺼져 있어요. 브라우저 설정에서 켤 수 있어요.'); })) : null,
      menuRow('키워드 알림', go(async () => (await import('../talk/room-more.ts')).openKeywords(c))), menuRow('PIN 잠금', go(async () => (await import('../talk/pin.ts')).openPinSetup(c.session, paint)))),
    menuGroup('화면', menuRow('언어/Language', go(async () => (await import('../talk/lang-ui.ts')).openLang()))),
    menuGroup('연결', menuRow('로그아웃', go(async () => { await c.logout().catch(() => {}); end(); }), 'is-danger'))), { label: '설정' });
}
function openMyQr(me: string) {
  const url = `${location.origin}${location.pathname}#/friends?add=${encodeURIComponent(me)}`;
  const send = actBtn('주소 보내기', 'btn--block', async () => { try { if (navigator.share) await navigator.share({ text: `까까바톡에서 친구해요! ${url}` }); else { await navigator.clipboard.writeText(url); toast('친구 추가 주소를 복사했어요'); } } catch { /* 공유 창을 닫은 것 */ } });
  openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '내 친구 추가 QR'), qrImg(url, '내 친구 추가 QR 코드'), h('p', { class: 'muted' }, '친구가 휴대폰 카메라로 찍으면 내 아이디가 채워져요.'), send), { label: '내 친구 추가 QR' });
}

export function friendsPage(): Page {
  let preset = (new URLSearchParams(location.hash.split('?')[1] ?? '').get('add') ?? '').slice(0, 255); // 친구가 보낸 링크로 들어오면 아이디를 채운다
  const search = h('input', { class: 'inp talk-find', type: 'search', 'aria-label': '친구 찾기', placeholder: '이름이나 아이디로 찾기', autocomplete: 'off' }), people = h('div', {});
  const top = h('div', { class: 'talk-top' }, search, iconBtn(icUserPlus, '친구 추가', () => { if (client) openAddFriend(client); }), iconBtn(icGear, '설정', () => { if (client) openSettings(client); }));
  const meBox = h('section', { class: 'talk-me' });
  const page = talkPage('친구', (c) => {
    if (preset) { openAddFriend(c, preset); preset = ''; }
    const me = c.session.userId, friends = new Map<string, { name: string; avatar?: string }>();
    for (const r of c.rooms.values()) if (!r.invite) for (const id of others(r, me)) friends.set(id, r.members[id]!);
    const status = publicStatus(c.me.extra, c.me.status ?? '');
    const mine = h('button', { type: 'button', onclick: () => openProfile(c) }, avatar(c.me.name, c.me.avatar, me), h('span', { class: 'talk-row__t' }, h('b', {}, raw(c.me.name)), h('small', {}, status ? raw(status) : '상태 메시지를 남겨 보세요')));
    mine.className = 'talk-row';
    set(meBox, mine, iconBtn(icQr, '내 친구 추가 QR', () => openMyQr(me)));
    const data = friendsOf(c), blocked = blockedOf(c), names = new Map([...friends].map(([id, f]) => [id, f.name]));
    const row = (id: string, name: string, small: string) => {
      const b = h('button', { type: 'button', class: 'talk-row btn', onclick: () => openPerson(c, id, names.get(id) ?? name, friends.get(id)?.avatar) }, avatar(name, friends.get(id)?.avatar, id), h('span', { class: 'talk-row__t' }, h('b', {}, raw(name)), h('small', {}, raw(small))));
      b.className = 'talk-row'; return h('li', {}, b);
    };
    const drawList = () => {
      const q = search.value.trim(), mine = friendList(data, names, blocked, q);
      const met = [...friends].filter(([id, f]) => !data.friends[id] && !blocked.includes(id) && (!q || f.name.toLowerCase().includes(q.toLowerCase()) || id.includes(q.toLowerCase()))).sort((a, b) => a[1].name.localeCompare(b[1].name, 'ko'));
      const hidden = Object.entries(data.friends).filter(([id, f]) => f.hidden && !blocked.includes(id));
      const favs = mine.filter((f) => f.fav), rest = mine.filter((f) => !f.fav), rowsOf = (list: typeof mine) => h('ul', { class: 'talk-list' }, ...list.map((f) => row(f.id, f.name, shortId(f.id, me))));
      set(people, favs.length ? h('h3', {}, '즐겨찾기') : null, favs.length ? rowsOf(favs) : null, h('h3', {}, `친구 ${rest.length}`),
        rest.length ? rowsOf(rest) : q ? h('p', { class: 'muted' }, '찾는 친구가 없어요.') : h('div', { class: 'talk-hello' }, h('p', {}, favs.length ? '다른 친구도 불러 보세요.' : '친구를 추가하면 여기에 모여요.'), actBtn('아이디로 추가', 'btn--sm', async () => openAddFriend(c)), actBtn('내 QR 보여 주기', 'btn--sm btn--ghost', async () => openMyQr(me))),
        met.length ? h('h3', {}, `대화한 사람 ${met.length}`) : null, met.length ? h('ul', { class: 'talk-list' }, ...met.map(([id, f]) => row(id, f.name, shortId(id, me)))) : null,
        hidden.length ? h('details', {}, h('summary', {}, `숨긴 친구 ${hidden.length}`), h('ul', { class: 'talk-list' }, ...hidden.map(([id, f]) => row(id, f.name ?? names.get(id) ?? id, shortId(id, me))))) : null,
        blocked.length ? h('details', {}, h('summary', {}, `차단한 사람 ${blocked.length}`), h('ul', { class: 'talk-list' }, ...blocked.map((id) => h('li', { class: 'talk-row' }, h('span', { class: 'talk-row__t' }, h('b', {}, raw(shortId(id, me)))), actBtn('차단 풀기', 'btn--sm btn--ghost', async () => { await setBlocked(c, id, false); toast('차단을 풀었어요'); }))))) : null);
    };
    search.oninput = drawList; drawList();
    const club = (r: Room) => /^(board|market)$/.test(kindOf(r));
    const invited = (f: (r: Room) => boolean) => [...c.rooms.values()].filter((r) => r.invite && f(r)).length;
    const short = (href: string, ic: () => SVGElement, label: string, n = 0) => h('a', { href }, h('span', { class: n ? 'talk-bite' : 'talk-whole' }, h('span', { class: 'talk-short' }, ic()), n ? h('i', { class: 'num', 'aria-label': `초대 ${n}` }, n) : null), h('span', {}, label));
    const bday = actBtn('', '', async () => (await import('../talk/profile-extra.ts')).birthdayFriends(c)); bday.className = ''; set(bday, h('span', { class: 'talk-short' }, icUser()), h('span', {}, '이달 생일'));
    const nav = h('nav', { class: 'talk-shorts', 'aria-label': '커뮤니티 바로가기' }, short('#/club', icPeople, '커뮤니티', invited((r) => isSpace(r) || club(r))), short('#/story', icStory, '스토리', invited((r) => !isSpace(r) && !isChat(r) && !club(r))), short('#/calendar', icCalendar, '달력'), bday);
    return [top, meBox, nav, people];
  });
  const timer = setInterval(() => { if (!document.hidden) paint(); }, 30000);
  return { ...page, dispose: () => { clearInterval(timer); page.dispose?.(); } };
}
