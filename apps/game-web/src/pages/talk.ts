import '../talk/list-menu.css';
import { markedUnread, roomFolders, roomHidden, roomTags } from '../talk/list-settings.ts';
import { playVoice, setVoice, voiceOn } from '../talk/voice.ts';
import { fmtNum, h, set, toast, withBusy, raw, tr } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { qrImg } from '../ui/qr.ts';
import { facePicker } from '../talk/face-pick.ts';
import { friendList } from '../talk/kit/contacts.ts';
import { blockedOf, friendsOf, setBlocked, titleFor } from '../talk/friends.ts';
import { emptyProfile, PROFILE2, setBirthday } from '../talk/kit/profile2.ts';
import { openPerson } from '../talk/people.ts';
import { openModal } from '../ui/modal.ts';
import { actBtn, avatar, client, draftKeyOf, end, message, paint, roomHref, shortId, talkPage, time } from '../talk/session.ts';
import { maybeFriends, openClose } from '../talk/people-more.ts';
import { icMore, icNewChat, icPeople, icSearch, icStory, icUserPlus, iconBtn, menuGroup, menuRow } from '../talk/menu-ui.ts';
import { icGift, icStore } from '../ui/icons.ts';
import { adTop } from '../ui/ads.ts';
import { setSfx, sfxOn } from '../ui/sfx.ts';
import { pushOn, togglePush } from '../talk/push.ts';
import { SUMMON } from '../talk/summon-data.ts';
import { openAddFriend, openNewChat } from '../talk/new-chat.ts';
import { orderTag } from '../talk/app/shop.ts';
import type { Order } from '../talk/shop-order.ts';
import { dealCount, myShopsIn, openOrders, shopRow, talkStrip } from '../talk/shop-list.ts';
import { routeOn } from '../ui/features.ts';
import { asking, canAnswer, isChat, isSpace, kindOf, lastTs, others, roomTitle, stateOf, twins, type MatrixClient, type Msg, type Room } from '../talk/matrix.ts';

/** 방 사진. 없으면 1:1 대화 상대의 프로필 사진 */
function face(r: Room, me: string) { const own = stateOf(r, 'm.room.avatar').url; if (typeof own === 'string' && own) return own; const o = others(r, me); return !r.title && o.length === 1 ? r.members[o[0]!]!.avatar : undefined; }

/** 방 얼굴: 사진이 없는 단체방은 사람 얼굴을 모아 보여 준다 */
function roomFace(r: Room, me: string) {
  const name = roomTitle(r, me), own = face(r, me), o = others(r, me);
  const pic = !own && o.length > 1 ? h('span', { class: 'talk-faces', 'data-n': Math.min(o.length, 4), 'aria-hidden': 'true' }, ...o.slice(0, 4).map((id) => avatar(r.members[id]!.name, r.members[id]!.avatar, id))) : avatar(name, own, !r.title && o[0] ? o[0] : r.id);
  return h('span', { class: 'talk-whole' }, pic);
}
const unreadMark = (n: number) => n > 0 ? h('i', { class: 'k-n num', 'aria-label': `안 읽은 메시지 ${n}개` }, n > 99 ? '99+' : fmtNum(n)) : h('i', { class: 'k-n', role: 'img', 'aria-label': '안 읽음으로 표시됨' });
const count = (n: number) => n ? h('span', { class: 'num talk-many' }, n) : null;
/** 위쪽 돋보기: 찾기 칸을 펴고 접는다. 접으면 찾던 말도 지운다 */
function findTool(input: HTMLInputElement, label: string, redraw: () => void) {
  input.hidden = true;
  const b = iconBtn(icSearch, label, () => { input.hidden = !input.hidden; b.setAttribute('aria-expanded', String(!input.hidden)); if (input.hidden) { input.value = ''; redraw(); } else input.focus(); });
  b.setAttribute('aria-expanded', 'false'); return b;
}
/** 목록에 보여 줄 한 줄: 입력 중 → 쓰다 만 글 → 예약·견적 상태(새 글이 없을 때) → 마지막 글 */
function preview(c: MatrixClient, rooms: readonly Room[], last?: Msg, order?: Order): HTMLElement {
  const me = c.session.userId, r = rooms[0]!;
  for (const x of rooms) { const t = x.mine.get('m.typing') as { user_ids?: string[]; at?: number } | undefined, who = Date.now() - (t?.at ?? 0) < 10_000 ? t?.user_ids?.find((u) => u !== me) : undefined; if (who) return h('small', { class: 'is-live' }, r.title ? `${x.members[who]?.name ?? ''} 입력 중` : '입력 중'); }
  let draft = ''; try { draft = sessionStorage.getItem(draftKeyOf(me, r.id)) ?? ''; } catch { /* 저장소를 쓸 수 없는 환경 */ }
  if (draft.trim()) return h('small', {}, h('em', {}, '쓰던 글'), raw(` ${draft.trim().slice(0, 80)}`));
  if (order) return h('small', { class: 'sh-state' }, h('b', {}, orderTag(order, me)), raw(` ${order.mine.title}`));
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

/** 길게 누르기·오른쪽 단추. 아이폰은 contextmenu를 보내지 않아 시간을 직접 잰다 */
function onHold(el: HTMLElement, fn: () => void) {
  let timer = 0, held = false;
  const stop = () => clearTimeout(timer);
  el.addEventListener('touchstart', () => { held = false; stop(); timer = window.setTimeout(() => { held = true; fn(); }, 450); }, { passive: true });
  for (const ev of ['touchmove', 'touchend', 'touchcancel']) el.addEventListener(ev, stop, { passive: true });
  el.addEventListener('mousedown', () => { held = false; });
  el.addEventListener('contextmenu', (e) => { e.preventDefault(); stop(); if (!held) { held = true; fn(); } });
  el.addEventListener('click', (e) => { if (held) { held = false; e.preventDefault(); } }, true);
}

export function talkListPage(): Page {
  // shortcut: 불러온 글에서만 찾는다(방마다 최근 50개 + 더 본 대화). 오래된 글까지 찾아야 하면 서버 검색(/search)을 붙인다
  const find = h('input', { class: 'inp talk-find', type: 'search', 'aria-label': '대화방 이름·최근 대화 찾기', placeholder: '대화방 이름·최근 대화 찾기', autocomplete: 'off' });
  find.addEventListener('input', paint);
  const tools = [findTool(find, '대화 찾기', paint), iconBtn(icNewChat, '새 대화', () => { if (client) openNewChat(client); })], ad = adTop(1);
  const box = h('div', {}), start = h('div', { class: 'talk-start' }, actBtn('새 대화', 'btn--sm btn--ghost', async () => { if (client) openNewChat(client); }), actBtn('단톡방 만들기', 'btn--sm', async () => { if (client) openNewChat(client, true); }));
  let selected = 'all'; // all·unread·one·groups·deal·ask·team·hidden 또는 'f:폴더 이름'
  const filters = h('nav', { class: 'talk-filters', 'aria-label': '대화 필터' });
  const filterButton = (label: string | Node, filter: string) => {
    const button = h('button', { type: 'button', class: 'talk-filter', 'aria-pressed': String(selected === filter) }, label);
    button.addEventListener('click', () => { selected = filter; paint(); [...filters.children].find((x) => (x as HTMLElement).dataset.filter === filter)?.dispatchEvent(new CustomEvent('kkb-focus')); });
    button.addEventListener('kkb-focus', () => { button.focus(); button.scrollIntoView({ block: 'nearest', inline: 'center' }); });
    button.dataset.filter = filter;
    return button;
  };
  const news = h('a', { class: 'talk-care', href: '#/help', hidden: true }, '운영자가 도움 요청에 답했어요. 눌러서 보기'); let checked = false;
  const page = talkPage('채팅', (c) => {
    if (!checked) { checked = true; void import('../talk/care.ts').then((x) => x.helpNews(c)).then((n) => { news.hidden = !n; }, () => {}); }
    const me = c.session.userId, all = (r: Room) => twins(c.rooms, r, me), ts = (r: Room) => Math.max(...all(r).map(lastTs));
    const trade = routeOn('#/shops'), shops = trade ? myShopsIn(c) : new Map<string, never>(), orders = trade ? openOrders(c) : new Map<string, never>();
    const rooms = [...c.rooms.values()].filter((r) => shops.has(r.id) || isChat(r) && all(r)[0] === r).sort((a, b) => Number(b.invite) - Number(a.invite) || Number(b.fav) - Number(a.fav) || ts(b) - ts(a));
    if (!rooms.length) return [h('section', { class: 'empty-state' }, h('p', { class: 'empty-state__title' }, '아직 대화가 없어요'), h('p', {}, '친구를 골라 첫 대화를 시작해 보세요.'), actBtn('새 대화 시작', '', async () => openNewChat(c)), actBtn('단톡방 만들기', 'btn--ghost', async () => openNewChat(c, true)))];
    const q = find.value.trim().toLowerCase();
    const folders = roomFolders([...c.rooms.values()].filter((r) => isChat(r) && !r.encrypted && !roomHidden(c, r))), hides = rooms.some((r) => roomHidden(c, r));
    if (selected.startsWith('f:') ? !folders.includes(selected.slice(2)) : selected === 'hidden' ? !hides : !trade && ['deal', 'ask', 'team'].includes(selected)) selected = 'all';
    const left = filters.scrollLeft, waiting = rooms.filter((r) => !roomHidden(c, r)).reduce((s, r) => s + all(r).reduce((n, x) => n + x.unread, 0), 0);
    set(filters, filterButton('전체', 'all'), filterButton(h('span', { class: 'k-pill' }, '안 읽음', waiting ? unreadMark(waiting) : null), 'unread'), filterButton('친구 1:1', 'one'), filterButton('단톡', 'groups'),
      ...(trade ? [filterButton(h('span', { class: 'k-pill' }, '단골특가', count(dealCount(shops, false))), 'deal'), filterButton(h('span', { class: 'k-pill' }, '견적·문의', count(orders.size)), 'ask'), filterButton(h('span', { class: 'k-pill' }, '공동구매', count(dealCount(shops, true))), 'team')] : []), ...folders.map((x) => filterButton(raw(x), `f:${x}`)), hides ? filterButton('숨긴 대화방', 'hidden') : null);
    filters.scrollLeft = left;
    const rows = rooms.map((r) => {
      const unread = all(r).reduce((s, x) => s + x.unread, 0), marked = all(r).some(markedUnread);
      if (roomHidden(c, r) !== (selected === 'hidden')) return null;
      if (selected.startsWith('f:') && !all(r).some((x) => roomTags(x)['u.' + selected.slice(2)])) return null;
      if (selected === 'unread' && !r.invite && !unread && !marked) return null;
      const shop = shops.get(r.id), group = !!r.title || others(r, me).length > 1, order = all(r).map((x) => orders.get(x.id)).find((x) => x);
      if (shop ? selected === 'one' || selected === 'groups' || selected === 'ask' : selected === 'deal' || selected === 'team' || selected === 'ask' && !order || selected === 'groups' && !group || selected === 'one' && group) return null;
      if (shop) return q && !`${r.title} ${shop.area}`.toLowerCase().includes(q) ? null : shopRow(c, r, shop, selected === 'deal' || selected === 'team' ? selected : 'all');
      const name = titleFor(c, r), msgs = all(r).flatMap((x) => x.msgs).sort((a, b) => a.ts - b.ts);
      const hit = q ? msgs.filter((m) => !m.deleted && m.body.toLowerCase().includes(q)).at(-1) : undefined;
      if (q && !hit && !name.toLowerCase().includes(q)) return null;
      if (r.invite) return inviteRow(c, r);
      const last = hit ?? msgs.at(-1), count = others(r, me).length + 1;
      const menu = async () => { const { openListMenu } = await import('../talk/list-menu.ts'); openListMenu(c, r); };
      const row = h('li', { class: `talk-list-entry${unread || marked ? ' is-new' : ''}` }, h('a', { class: 'talk-row', href: roomHref(r.id) }, roomFace(r, me),
        h('span', { class: 'talk-row__t' }, h('b', {}, h('span', {}, raw(name)), canAnswer(r, me) && asking(r).length ? h('span', { class: 'inv-tag' }, tr('신청 {0}명').replace('{0}', String(asking(r).length))) : null, count > 2 ? h('span', { class: 'talk-count num' }, count) : null, r.fav ? h('span', { class: 'talk-flag', role: 'img', 'aria-label': '위에 고정됨' }, raw('📌')) : null, c.muted.has(r.id) ? h('span', { class: 'talk-flag', role: 'img', 'aria-label': '알림 꺼짐' }, raw('🔕')) : null), hit ? h('small', {}, raw(hit.body)) : preview(c, all(r), last, unread ? undefined : order)),
        h('span', { class: 'talk-row__m num' }, time(last?.ts ?? 0), unread || marked ? unreadMark(unread) : null)),
        !r.encrypted ? iconBtn(icMore, tr('{0} 정리').replace('{0}', () => name), menu) : null);
      if (!r.encrypted) onHold(row, () => void menu());
      return row;
    }).filter((x) => x !== null);
    set(box, rows.length ? h('ul', { class: 'talk-list talk-rooms' }, ...rows) : h('p', { class: 'empty', role: 'status' }, selected === 'unread' && !q ? '읽지 않은 대화가 없어요.' : selected === 'groups' && !q ? '단체 대화가 없어요.' : selected === 'deal' && !q ? '단골 가게가 없어요. 가게를 찾아 단골이 되면 특가가 여기에 보여요.' : selected === 'ask' && !q ? '진행 중인 견적이나 예약이 없어요.' : selected === 'team' && !q ? '단골 가게에서 연 공동구매가 없어요.' : '찾는 대화가 없어요.'),
      ['deal', 'ask', 'team'].includes(selected) ? h('div', { class: 'talk-start' }, h('a', { class: 'btn btn--sm', href: '#/shops' }, selected === 'ask' ? '견적 요청하기' : '가게 찾기'), h('a', { class: 'btn btn--sm btn--ghost', href: '#/bookings' }, '견적·예약 보기')) : null);
    return [news, find, start, ...(trade ? [talkStrip(c, shops)].filter((x) => x !== null) : []), filters, ad, box];
  });
  return { ...page, tools };
}

export function openProfile(c: MatrixClient) {
  const name = h('input', { class: 'inp', maxlength: 30, required: true, value: c.me.name });
  const prof = (c.account.get(PROFILE2) ?? {}) as { birthday?: { y?: number; m: number; d: number } }, bd = prof.birthday, was = bd?.y ? `${bd.y}-${String(bd.m).padStart(2, '0')}-${String(bd.d).padStart(2, '0')}` : '';
  const birth = h('input', { class: 'inp', type: 'date', min: '1900-01-01', max: new Date().toISOString().slice(0, 10), value: was });
  const save = h('button', { class: 'btn btn--block', type: 'submit' }, '저장');
  const form = h('form', { class: 'sheet talk-ask' }, h('h2', {}, '내 프로필'), ...facePicker(c), h('label', { class: 'field' }, '이름', name), actBtn('상태·링크·생일 공개 설정', 'btn--ghost btn--block', async () => { m.close(); await (await import('../talk/profile-extra.ts')).editProfileExtra(c); }), h('label', { class: 'field' }, '생년월일 (나만 보여요. 동네 장터에서 나이를 확인할 때만 써요)', birth), save);
  const m = openModal(form, { label: '내 프로필' });
  form.addEventListener('submit', (ev) => {
    ev.preventDefault(); const v = name.value.trim(); if (!v) return;
    void withBusy(save, async () => { try { if (v !== c.me.name) await c.setName(v);
      if (birth.value && birth.value !== was) { const [y, mo, d] = birth.value.split('-').map(Number); await c.setAccount(PROFILE2, { ...prof, birthday: setBirthday(emptyProfile(), mo!, d!, y).birthday }); }
      m.close(); toast('프로필을 저장했어요'); } catch (e) { toast(message(e), 'err'); } });
  });
}

/** 어느 탭에서나 여는 설정과 내 QR */
export const openMySettings = () => { if (client) openSettings(client); };
export const openMyCode = () => { if (client) openMyQr(client.session.userId); };
/** 내 계정 설정을 한곳에 */
function openSettings(c: MatrixClient) {
  const go = (fn: () => Promise<unknown>) => async () => { m.close(); await fn(); };
  const admin = menuGroup('관리자', menuRow('총괄 관리자', go(async () => { location.hash = '#/talk-admin'; })))!; admin.hidden = true;
  void import('./talk-admin.ts').then((x) => x.myRole(c)).then((r) => { admin.hidden = !r; }, () => {}); // 관리자에게만 보인다. 막는 일은 서버가 한다
  const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '설정'), admin,
    menuGroup('내 계정', menuRow('내 프로필', go(async () => openProfile(c))), menuRow('아이디 바꾸기', go(async () => { const x = await import('../talk/nick.ts'); await x.askNicks([c.session.userId]); x.openMyId(c); })), menuRow('상태·링크·생일 공개 설정', go(async () => (await import('../talk/profile-extra.ts')).editProfileExtra(c))), menuRow('개인정보와 약관', go(async () => { location.hash = '#/my-info'; })), menuRow('친한 친구', go(async () => openClose(c)))),
    menuGroup('알림과 잠금',
      menuRow('보안 점검', go(async () => { location.hash = '#/security'; })),
      menuRow(voiceOn() ? '앱 사용 중 까까바 음성 끄기' : '앱 사용 중 까까바 음성 켜기', go(async () => {
        setVoice(!voiceOn());
        if (!voiceOn()) toast('까까바 음성 알림을 껐어요.');
        else if (!await playVoice(true)) toast('기기 소리와 브라우저 재생 설정을 확인해 주세요.', 'err');
      })),
      menuRow('까까바 알림음 미리 듣기', async () => {
        if (!await playVoice(true)) toast('기기 소리와 브라우저 재생 설정을 확인해 주세요.', 'err');
      }),
      menuRow(pushOn() ? '앱을 닫았을 때 알림 끄기' : '앱을 닫아도 알림 받기', go(async () => togglePush(c))),
      menuRow(c.account.get(SUMMON)?.off === true ? '경매 긴급 호출 알림 켜기' : '경매 긴급 호출 알림 끄기', go(async () => { const off = c.account.get(SUMMON)?.off !== true; await c.setAccount(SUMMON, { ...c.account.get(SUMMON), off }); toast(off ? '긴급 호출이 와도 알리지 않아요. 카드는 대화방에 남아요.' : '긴급 호출을 알려 드려요.'); })),
      menuRow('키워드 알림', go(async () => (await import('../talk/room-more.ts')).openKeywords(c))), menuRow('PIN 잠금', go(async () => (await import('../talk/pin.ts')).openPinSetup(c.session, paint)))),
    menuGroup('화면', menuRow('쉬운 화면 (큰 글자)', go(async () => { location.hash = '#/simple'; })), menuRow('언어/Language', go(async () => (await import('../talk/lang-ui.ts')).openLang())), menuRow(sfxOn() ? '효과음 끄기' : '효과음 켜기', go(async () => setSfx(!sfxOn())))),
    menuGroup('연결', menuRow('앱처럼 쓰기 (아이콘, 알림, 연락처)', go(async () => (await import('../talk/app-setup.ts')).openAppSetup(c))), menuRow('공지사항', go(async () => { location.hash = '#/notices'; })), menuRow('운영자에게 도움 요청', go(async () => { location.hash = '#/help'; })), menuRow('로그아웃', go(async () => { await c.logout().catch(() => {}); end(); }), 'is-danger'))), { label: '설정' });
}
function openMyQr(me: string) {
  const url = `${location.origin}${location.pathname}#/friends?add=${encodeURIComponent(me)}`;
  const send = actBtn('주소 보내기', 'btn--block', async () => { try { if (navigator.share) await navigator.share({ text: `까까바톡에서 친구해요! ${url}` }); else { await navigator.clipboard.writeText(url); toast('친구 추가 주소를 복사했어요'); } } catch { /* 공유 창을 닫은 것 */ } });
  openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '내 친구 추가 QR'), qrImg(url, '내 친구 추가 QR 코드'), h('p', { class: 'muted' }, '친구가 휴대폰 카메라로 찍으면 내 아이디가 채워져요.'), send), { label: '내 친구 추가 QR' });
}

export function friendsPage(): Page {
  let preset = (new URLSearchParams(location.hash.split('?')[1] ?? '').get('add') ?? '').slice(0, 255); // 친구가 보낸 링크로 들어오면 아이디를 채운다
  const search = h('input', { class: 'inp talk-find', type: 'search', 'aria-label': '친구 찾기', placeholder: '이름이나 아이디로 찾기', autocomplete: 'off' }), people = h('div', {});
  const lead = h('button', { class: 'k-me', type: 'button', title: '내 프로필', onclick: () => { if (client) openProfile(client); } }, '친구');
  const tools = [findTool(search, '친구 찾기', () => search.dispatchEvent(new Event('input'))), iconBtn(icUserPlus, '친구 추가', () => { if (client) openAddFriend(client); })], ad = adTop(0);
  const shut = new Set(['hidden', 'blocked']); // 접어 둔 묶음
  const part = (key: string, title: string, ...body: (HTMLElement | null)[]) => {
    const d = h('details', { class: 'k-part', open: !shut.has(key) }, h('summary', {}, title), ...body);
    d.addEventListener('toggle', () => { if (d.open) shut.delete(key); else shut.add(key); }); return d;
  };
  const page = talkPage('친구', (c) => {
    if (preset) { openAddFriend(c, preset); preset = ''; }
    const me = c.session.userId, friends = new Map<string, { name: string; avatar?: string }>();
    for (const r of c.rooms.values()) if (!r.invite) for (const id of others(r, me)) friends.set(id, r.members[id]!);
    set(lead, avatar(c.me.name, c.me.avatar, me), h('span', {}, raw(c.me.name)));
    const data = friendsOf(c), blocked = blockedOf(c), names = new Map([...friends].map(([id, f]) => [id, f.name]));
    const row = (id: string, name: string, small: string) => {
      const b = h('button', { type: 'button', class: 'talk-row btn', onclick: () => openPerson(c, id, names.get(id) ?? name, friends.get(id)?.avatar) }, avatar(name, friends.get(id)?.avatar, id), h('span', { class: 'talk-row__t' }, h('b', {}, raw(name)), h('small', {}, raw(small))));
      b.className = 'talk-row'; return h('li', {}, b);
    };
    const drawList = () => {
      const q = search.value.replace(/\s+/g, '').toLowerCase(), fits = (id: string, name: string) => !q || name.replace(/\s+/g, '').toLowerCase().includes(q) || id.includes(q) || shortId(id, me).includes(q);
      const mine = friendList(data, names, blocked).filter((f) => fits(f.id, f.name));
      const met = [...friends].filter(([id, f]) => !data.friends[id] && !blocked.includes(id) && fits(id, f.name)).sort((a, b) => a[1].name.localeCompare(b[1].name, 'ko'));
      const maybe = q ? [] : maybeFriends(c);
      const hidden = Object.entries(data.friends).filter(([id, f]) => f.hidden && !blocked.includes(id));
      const favs = mine.filter((f) => f.fav), rest = mine.filter((f) => !f.fav), rowsOf = (list: typeof mine) => h('ul', { class: 'talk-list' }, ...list.map((f) => row(f.id, f.name, shortId(f.id, me))));
      set(people, favs.length ? part('fav', `즐겨찾기 ${favs.length}`, rowsOf(favs)) : null, q ? null : news(), part('all', `친구 ${rest.length}`, rest.length ? rowsOf(rest) : q ? h('p', { class: 'muted' }, '찾는 친구가 없어요.') : h('div', { class: 'talk-hello' }, h('p', {}, favs.length ? '다른 친구도 불러 보세요.' : '친구를 추가하면 여기에 모여요.'), actBtn('아이디로 추가', 'btn--sm', async () => openAddFriend(c)), actBtn('내 QR 보여 주기', 'btn--sm btn--ghost', async () => openMyQr(me)))),
        !q && maybe.length ? part('maybe', `알 수도 있는 친구 ${maybe.length}`, h('ul', { class: 'talk-list' }, ...maybe.map((x) => row(x.id, names.get(x.id) ?? x.id, tr(x.why))))) : null,
        met.length ? part('met', `대화한 사람 ${met.length}`, h('ul', { class: 'talk-list' }, ...met.map(([id, f]) => row(id, f.name, shortId(id, me))))) : null,
        hidden.length ? part('hidden', `숨긴 친구 ${hidden.length}`, h('ul', { class: 'talk-list' }, ...hidden.map(([id, f]) => row(id, f.name ?? names.get(id) ?? id, shortId(id, me))))) : null,
        blocked.length ? part('blocked', `차단한 사람 ${blocked.length}`, h('ul', { class: 'talk-list' }, ...blocked.map((id) => h('li', { class: 'talk-row' }, h('span', { class: 'talk-row__t' }, h('b', {}, raw(shortId(id, me)))), actBtn('차단 풀기', 'btn--sm btn--ghost', async () => { await setBlocked(c, id, false); toast('차단을 풀었어요'); }))))) : null);
    };
    const club = (r: Room) => /^(board|market)$/.test(kindOf(r)), work = (r: Room) => kindOf(r) === 'work';
    const invited = (f: (r: Room) => boolean) => [...c.rooms.values()].filter((r) => r.invite && f(r)).length;
    const line = (ic: () => SVGElement, label: string, go: () => unknown) => h('li', {}, h('button', { class: 'talk-row', type: 'button', onclick: () => void go() }, h('span', { class: 'talk-short' }, ic()), h('span', { class: 'talk-row__t' }, h('b', {}, label))));
    /** 받은 초대와 이달 생일 */
    function news() {
      const clubs = invited((r) => isSpace(r) || club(r)), jobs = invited(work), stories = invited((r) => !isSpace(r) && !isChat(r) && !club(r) && !work(r));
      return h('ul', { class: 'talk-list' }, clubs ? line(icPeople, `커뮤니티 초대 ${clubs}개`, () => { location.hash = '#/club'; }) : null, jobs ? line(icPeople, `업무 공간 초대 ${jobs}개`, () => { location.hash = '#/work'; }) : null, stories ? line(icStory, `스토리 초대 ${stories}개`, () => { location.hash = '#/story'; }) : null,
        line(icStore, '가게 톡과 오늘의 특가', () => { location.hash = '#/shops'; }), line(icGift, '생일·기념일과 축하 카드', () => { location.hash = '#/anniv'; }));
    }
    search.oninput = drawList; drawList();
    const hello = h('div', {}); void import('../talk/likes-ui.ts').then((x) => { const a = x.askLikes(); if (a) hello.append(a); }).catch(() => {});
    return [search, ad, people, hello];
  });
  const timer = setInterval(() => { if (!document.hidden) paint(); }, 30000);
  return { ...page, lead, tools, dispose: () => { clearInterval(timer); page.dispose?.(); } };
}
