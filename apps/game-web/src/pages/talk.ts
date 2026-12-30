import { blank, clearBtn } from '../ui/blank.ts';
import '../lay.css';
import { noteBar, noteRow } from '../talk/note-row.ts';
import { loadNews, newsRow } from '../talk/news-row.ts';
import { asker, deskSeen, deskState, deskTitle, isDeskChat, STATES, supportNow, takeDesk } from '../talk/desk-chat.ts';
import { isShopChat, shopTitle, shopVerified, watchShop } from '../talk/shop-chat.ts';
import '../talk/list-menu.css';
import { shut, shutAll } from '../talk/own-data.ts';
import { markedUnread, roomFolders, roomHidden, roomTags } from '../talk/list-settings.ts';
import { acts, fmtNum, h, set, toast, raw, tr } from '../ui/dom.ts';
import { pointPill, type Page } from '../ui/shell.ts';
import { friendList } from '../talk/kit/contacts.ts';
import { blockedOf, friendsOf, titleFor } from '../talk/friends.ts';
import { openPerson } from '../talk/people.ts';
import { peek } from '../talk/peek.ts';
import { dayChip } from '../talk/friend-day.ts';
import { markRow, openMarks } from '../talk/marks.ts';
import '../talk/profile-home.css';
import { openModal } from '../ui/modal.ts';
import { actBtn, avatar, client, draftKeyOf, message, paint, roomHref, shortId, talkPage, time } from '../talk/session.ts';
import { maybeFriends } from '../talk/people-more.ts';
import { icMore, icNewChat, icPeople, icSearch, icStory, icUserPlus, iconBtn, menuRow } from '../talk/menu-ui.ts';
import { icChat, icGift, icStore } from '../ui/icons.ts';
import { lucide } from '../ui/lucide.ts';
import { adTop } from '../ui/ads.ts';
import { pickSlot } from '../talk/pick-ad.ts';
import { openAddFriend, openNewChat } from '../talk/new-chat.ts';
import { orderTag } from '../talk/app/shop.ts';
import type { Order } from '../talk/shop-order.ts';
import { dealCount, myShopsIn, openOrders, shopRow, talkStrip } from '../talk/shop-list.ts';
import { routeOn } from '../ui/features.ts';
import { asking, canAnswer, isChat, isTalk, isSpace, kindOf, lastTs, others, roomTitle, stateOf, twins, type MatrixClient, type Msg, type Room } from '../talk/matrix.ts';

/** 방 사진. 없으면 1:1 대화 상대의 프로필 사진 */
function face(r: Room, me: string) { const own = stateOf(r, 'm.room.avatar').url; if (typeof own === 'string' && own) return own; const o = others(r, me); return !r.title && o.length === 1 ? r.members[o[0]!]!.avatar : undefined; }

/** 줄 안의 사진: 사진을 누르면 그 사람의 스토리 화면, 줄의 나머지를 누르면 대화 */
const facePress = (id: string, name: string, pic: string | undefined, el: HTMLElement) => h('span', { class: 'talk-whole', onclick: (e: Event) => { if (!client) return; e.preventDefault(); e.stopPropagation(); openPerson(client, id, name, pic); } }, el);
/** 방 얼굴: 사진이 없는 단체방은 사람 얼굴을 모아 보여 준다 */
function roomFace(r: Room, me: string) {
  const who = isDeskChat(r) && asker(r) !== me ? r.members[asker(r)] : undefined; if (who) return h('span', { class: 'talk-whole' }, avatar(who.name, who.avatar, asker(r))); // 운영자에게는 물어본 회원의 얼굴
  const name = roomTitle(r, me), own = face(r, me), o = others(r, me);
  const pic = !own && o.length > 1 ? h('span', { class: 'talk-faces', 'data-n': Math.min(o.length, 4), 'aria-hidden': 'true' }, ...o.slice(0, 4).map((id) => avatar(r.members[id]!.name, r.members[id]!.avatar, id))) : avatar(name, own, !r.title && o[0] ? o[0] : r.id);
  const solo = !r.title && o.length === 1 && !isShopChat(r) && !isDeskChat(r) ? o[0]! : ''; return solo ? facePress(solo, r.members[solo]!.name, r.members[solo]!.avatar, pic) : h('span', { class: 'talk-whole' }, pic);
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
  const name = roomTitle(r, c.session.userId), me = c.session.userId;
  // 상담은 늘 회원이 연다. 상담 계정이 아닌 사람에게 온 '상담' 초대는 운영자인 척하는 것이다
  if (isDeskChat(r) && supportNow(() => c.onChange())?.user !== me) return h('li', { class: 'talk-row talk-invite' }, roomFace(r, me), h('span', { class: 'talk-row__t' }, h('b', {}, '운영자 확인 안 됨'), h('small', {}, '운영자는 먼저 상담을 걸지 않아요. 받지 마세요.')), actBtn('거절', 'btn--sm btn--ghost', () => c.leave(r.id)));
  return h('li', { class: 'talk-row talk-invite' }, roomFace(r, c.session.userId), h('span', { class: 'talk-row__t' }, h('b', {}, raw(name)), h('small', {}, '대화에 초대했어요')),
    actBtn('수락', 'btn--sm btn--primary', () => c.join(r.id)), actBtn('거절', 'btn--sm btn--ghost', () => c.leave(r.id)));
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

/** 이름 옆: 디데이, 계급과 직책. 친구에게만 */
const sideOf = (c: MatrixClient, id: string | undefined) => id && friendsOf(c).friends[id] ? [dayChip(c, id), markRow(c, id)] : [];
export function talkListPage(): Page {
  // shortcut: 불러온 글에서만 찾는다(방마다 최근 50개 + 더 본 대화). 오래된 글까지 찾아야 하면 서버 검색(/search)을 붙인다
  const find = h('input', { class: 'inp talk-find', type: 'search', 'aria-label': '대화방 이름·최근 대화 찾기', placeholder: '대화 찾기', autocomplete: 'off' });
  find.addEventListener('input', paint);
  const trade0 = routeOn('#/shops'), tools = [...(trade0 ? [pointPill] : [])] /* 새 대화는 아래 단추 하나: 친구를 여럿 고르면 단톡 */, ad = adTop(1), pick = pickSlot(paint);
  const friendsTab = h('a', { href: '#/friends' }, '친구');
  const box = h('div', {}), start = h('nav', { class: 'talk-start--top', 'aria-label': '톡 메뉴' }, h('a', { href: '#/talk', 'aria-current': 'page' }, '채팅'), friendsTab, h('a', { href: '#/story' }, '마이 스토리'), h('a', { href: '#/club' }, '커뮤니티'), iconBtn(icMore, '채팅 메뉴', () => { const c = client; if (c) void import('../talk/list-top.ts').then((x) => x.openTop(c)).catch((e) => toast(message(e), 'err')); }));
  const search = h('label', { class: 'talk-search' }, icSearch(), find), plus = h('button', { class: 'talk-new-btn', type: 'button', 'aria-label': '새 대화 (여럿 고르면 단톡)', onclick: () => { if (client) openNewChat(client); } }, icNewChat()), seek = h('div', { class: 'ly-seek' }, search, plus);
  let selected = 'all'; // all·unread·fav·one·groups·deal·ask·team·hidden 또는 'f:폴더 이름'
  const filters = h('nav', { class: 'talk-filters', 'aria-label': '대화 필터' });
  const filterButton = (label: string | Node, filter: string) => {
    const button = h('button', { type: 'button', class: 'talk-filter', 'aria-pressed': String(selected === filter) }, label);
    button.addEventListener('click', () => { selected = filter; paint(); [...filters.children].find((x) => (x as HTMLElement).dataset.filter === filter)?.dispatchEvent(new CustomEvent('kkb-focus')); });
    button.addEventListener('kkb-focus', () => { button.focus(); button.scrollIntoView({ block: 'nearest', inline: 'center' }); });
    button.dataset.filter = filter;
    return button;
  };
  const news = h('a', { class: 'talk-care', href: '#/help', hidden: true }, '운영자가 도움 요청에 답했어요. 눌러서 보기'); let checked = false, newsAsked = false;
  shutAll(); // 목록으로 나오면 잠근 방은 다시 잠긴다
  const page = talkPage('채팅', (c) => {
    const fresh = bookCount(c), nFriends = Object.keys(friendsOf(c).friends).length; /* 친구 수는 대화방 수와 따로: 추천 친구에서 더하면 저장 즉시 다시 그려져 늘어난다 */ set(friendsTab, '친구', nFriends ? h('span', { class: 'num talk-many', 'aria-label': tr('친구 {0}명').replace('{0}', String(nFriends)) }, String(nFriends)) : null, fresh ? h('b', { class: 'k-new num', 'aria-label': tr('연락처에서 찾은 새 친구 {0}명').replace('{0}', String(fresh)) }, String(fresh)) : null);
    if (!checked) { checked = true; void import('../talk/care.ts').then((x) => x.helpNews(c)).then((n) => { news.hidden = !n; }, () => {}); }
    const me = c.session.userId, all = (r: Room) => twins(c.rooms, r, me), ts = (r: Room) => Math.max(...all(r).map(lastTs));
    const trade = routeOn('#/shops'), shops = trade ? myShopsIn(c) : new Map<string, never>(), orders = trade ? openOrders(c) : new Map<string, never>();
    const rooms = [...c.rooms.values()].filter((r) => shops.has(r.id) || isTalk(r) && all(r)[0] === r).sort((a, b) => Number(b.invite) - Number(a.invite) || Number(b.fav) - Number(a.fav) || ts(b) - ts(a));
    const desks = rooms.filter(isDeskChat), help = desks.length ? supportNow(() => c.onChange()) : null; takeDesk(c, help); if (selected === 'desk' && !desks.length) selected = 'all';
    const none = rooms.length ? null : h('section', { class: 'empty-state talk-none' }, h('p', { class: 'empty-state__title' }, '아직 대화가 없어요'), h('p', {}, '친구를 골라 첫 대화를 시작해 보세요.'), acts(actBtn('새 대화 시작', '', async () => openNewChat(c)), actBtn('단톡방 만들기', 'btn--ghost', async () => openNewChat(c, true))));
    const q = find.value.trim().toLowerCase();
    if (!newsAsked) { newsAsked = true; void loadNews().then((y) => { if (y) paint(); }); }
    const folders = roomFolders([...c.rooms.values()].filter((r) => isChat(r) && !r.encrypted && !roomHidden(c, r))), hides = rooms.some((r) => roomHidden(c, r));
    if (selected.startsWith('f:') ? !folders.includes(selected.slice(2)) : selected === 'hidden' ? !hides : !trade && ['deal', 'ask', 'team', 'shopchat'].includes(selected)) selected = 'all';
    const asks = rooms.filter((r) => r.invite && !roomHidden(c, r)).length; if (selected === 'req' && !asks) selected = 'all';
    const left = filters.scrollLeft, waiting = rooms.filter((r) => !roomHidden(c, r)).reduce((s, r) => s + all(r).reduce((n, x) => n + x.unread, 0), 0);
    const seen = rooms.filter((r) => !roomHidden(c, r)), people = seen.filter((r) => !shops.has(r.id) && !isShopChat(r) && !isDeskChat(r)), many = people.filter((r) => r.id !== c.account.get('com.kkakkabatalk.self')?.room && (!!r.title || others(r, me).length > 1)).length, tab = (name: string, n: number, id: string) => filterButton(h('span', { class: 'k-pill' }, name, count(n)), id);
    // 추천 친구 등에서 더했지만 아직 대화방이 없는 친구도 '전체'와 '친구 1:1'에 보이고 센다. 누르면 그때 1:1 대화를 연다
    const withRoom = new Set(people.flatMap((r) => { const o = others(r, me); return !r.title && o.length === 1 ? [o[0]!] : []; })), blocked = new Set(blockedOf(c));
    const noRoom = Object.entries(friendsOf(c).friends).filter(([id]) => id !== me && !withRoom.has(id) && !blocked.has(id));
    set(filters, tab('전체', seen.length + noRoom.length, 'all'), filterButton(h('span', { class: 'k-pill' }, '안 읽음', waiting ? unreadMark(waiting) : null), 'unread'), ...(asks ? [tab('메시지 요청', asks, 'req')] : []), tab('즐겨찾기', seen.filter((r) => r.fav).length, 'fav'), tab('단톡', many, 'groups'), ...(desks.length ? [tab('상담', desks.length, 'desk')] : []),
      ...(trade ? [tab('매장 톡', seen.filter(isShopChat).length, 'shopchat'), tab('1:1 견적·문의', orders.size, 'ask'), tab('공동구매', dealCount(shops, true), 'team'), tab('단골특가', dealCount(shops, false), 'deal')] : []), tab('친구 1:1', people.length - many + noRoom.length, 'one'), ...folders.map((x) => filterButton(raw(x), `f:${x}`)), hides ? filterButton('숨긴 대화방', 'hidden') : null);
    filters.scrollLeft = left;
    const rows = rooms.map((r) => {
      const unread = all(r).reduce((s, x) => s + x.unread, 0), marked = all(r).some(markedUnread);
      if (roomHidden(c, r) !== (selected === 'hidden')) return null;
      if (selected.startsWith('f:') && !all(r).some((x) => roomTags(x)['u.' + selected.slice(2)])) return null;
      if (selected === 'fav' && !r.fav || selected === 'req' && !r.invite) return null;
      if (selected === 'unread' && !r.invite && !unread && !marked) return null;
      const shop = shops.get(r.id), solo = r.id === c.account.get('com.kkakkabatalk.self')?.room, group = !solo && (!!r.title || others(r, me).length > 1), order = all(r).map((x) => orders.get(x.id)).find((x) => x);
      const dk = isDeskChat(r); if (dk ? ['one', 'groups', 'deal', 'team', 'ask', 'shopchat'].includes(selected) : selected === 'desk') return null;
      const sc = isShopChat(r); if (sc ? ['one', 'groups', 'deal', 'team'].includes(selected) || selected === 'ask' && !order : selected === 'shopchat') return null;
      if (!sc && !dk && (shop ? selected === 'one' || selected === 'groups' || selected === 'ask' : selected === 'deal' || selected === 'team' || selected === 'ask' && !order || selected === 'groups' && !group || selected === 'one' && group)) return null;
      if (shop) return q && !`${r.title} ${shop.area}`.toLowerCase().includes(q) ? null : shopRow(c, r, shop, selected === 'deal' || selected === 'team' ? selected : 'all');
      const name = sc ? shopTitle(c, r) : dk ? deskTitle(r, me) : titleFor(c, r), msgs = all(r).flatMap((x) => x.msgs).sort((a, b) => a.ts - b.ts);
      const locked = shut(r.id), hit = q && !locked ? msgs.filter((m) => !m.deleted && m.body.toLowerCase().includes(q)).at(-1) : undefined;
      if (q && !hit && !name.toLowerCase().includes(q)) return null;
      if (r.invite) return inviteRow(c, r);
      const last = hit ?? msgs.at(-1), count = others(r, me).length + 1;
      const menu = async () => { const { openListMenu } = await import('../talk/list-menu.ts'); openListMenu(c, r); };
      const row = h('li', { class: `talk-list-entry${unread || marked ? ' is-new' : ''}` }, h('a', { class: 'talk-row', href: roomHref(r.id) }, roomFace(r, me),
        h('span', { class: 'talk-row__t' }, h('b', {}, h('span', {}, raw(name)), ...(!group && !solo && !sc && !dk ? sideOf(c, others(r, me)[0]) : []), solo || sc && !order && !shopVerified(c, r) || dk && deskSeen(r, me, help) !== 'ok' ? null : h('span', { class: 'talk-kind', 'data-k': order ? 'ask' : sc || dk ? 'shop' : group ? 'team' : 'one' }, order ? '1:1 견적·문의' : sc ? '매장 톡' : dk ? STATES[deskState(r)] : group ? '단톡' : '친구'), canAnswer(r, me) && asking(r).length ? h('span', { class: 'inv-tag' }, tr('신청 {0}명').replace('{0}', String(asking(r).length))) : null, count > 2 ? h('span', { class: 'talk-count num' }, count) : null, r.fav ? h('span', { class: 'talk-flag', role: 'img', 'aria-label': '위에 고정됨' }, lucide('pin')) : null, c.muted.has(r.id) ? h('span', { class: 'talk-flag', role: 'img', 'aria-label': '알림 꺼짐' }, raw('🔕')) : null), locked ? h('small', {}, '🔒 잠긴 대화방') : hit ? h('small', {}, raw(hit.body)) : preview(c, all(r), last, unread ? undefined : order)),
        h('span', { class: 'talk-row__m num' }, time(last?.ts ?? 0), unread || marked ? unreadMark(unread) : null)),
        !r.encrypted ? iconBtn(icMore, tr('{0} 정리').replace('{0}', () => name), menu) : null);
      if (!r.encrypted) onHold(row, () => void menu());
      if (sc && !order) watchShop(c, r, row);
      return row;
    }).filter((x) => x !== null);
    if (selected === 'all' || selected === 'one') for (const [id, f] of noRoom) {
      const name = f.name || id.slice(1).split(':')[0]!; if (q && !name.toLowerCase().includes(q)) continue;
      rows.push(h('li', { class: 'talk-list-entry' }, h('button', { class: 'talk-row', type: 'button', onclick: async (e: Event) => { const b = e.currentTarget as HTMLButtonElement; b.disabled = true; try { location.hash = roomHref(await c.openDm(id)); } catch (err) { toast(message(err), 'err'); b.disabled = false; } } },
        facePress(id, name, undefined, avatar(name, undefined, id)), h('span', { class: 'talk-row__t' }, h('b', {}, h('span', {}, raw(name)), ...sideOf(c, id), h('span', { class: 'talk-kind', 'data-k': 'one' }, '친구')), h('small', { class: 'muted' }, '아직 대화가 없어요. 눌러서 대화를 시작해요.')))));
    }
    const nw = selected === 'all' || selected === 'unread' ? newsRow(c, q, selected === 'unread', time) : null; if (nw) rows.unshift(nw);
    const hit = selected === 'all' && !q && rows.length ? pick() : null; if (hit) rows.splice(3, 0, h('li', { class: 'pick-row' }, hit)); // 관심사 광고는 세 번째 줄 뒤에 하나. 맨 아래 까까바 광고는 그대로 둔다
    set(box, none && !noRoom.length ? nw ? h('div', {}, h('ul', { class: 'talk-list talk-rooms' }, nw), none) : none : (rows.length ? h('ul', { class: 'talk-list talk-rooms' }, ...rows) : blank(q ? icSearch : icChat, selected === 'unread' && !q ? '읽지 않은 대화가 없어요.' : selected === 'fav' && !q ? '즐겨찾기한 대화가 없어요. 대화를 길게 눌러 즐겨찾기를 고르면 여기에 모여요.' : selected === 'groups' && !q ? '단체 대화가 없어요.' : selected === 'shopchat' && !q ? '아직 매장 톡이 없어요. 가게 화면에서 문의하면 여기에 모여요.' : selected === 'deal' && !q ? '단골 가게가 없어요. 가게를 찾아 단골이 되면 특가가 여기에 보여요.' : selected === 'ask' && !q ? '진행 중인 견적이나 예약이 없어요.' : selected === 'team' && !q ? '단골 가게에서 연 공동구매가 없어요.' : '찾는 대화가 없어요.', '', selected === 'all' && !q ? null : clearBtn(() => { find.value = ''; selected = 'all'; paint(); }, '모두 보기'))),
      ['deal', 'ask', 'team'].includes(selected) ? h('div', { class: 'talk-start' }, h('a', { class: 'btn btn--sm', href: '#/shops' }, selected === 'ask' ? '견적 요청하기' : '가게 찾기'), h('a', { class: 'btn btn--sm btn--ghost', href: '#/bookings' }, '견적·예약 보기')) : null);
    return [noteBar(c), start, seek, filters, news, ...(trade ? [talkStrip(c, shops)] : []), noteRow(c), box, ad].filter((x) => x !== null);
  });
  return { ...page, tools };
}

/** 내 프로필 홈. 생년월일은 [개인정보와 약관]에서 고친다 */
export const openProfile = (c: MatrixClient) => void import('../talk/profile-home.ts').then((x) => x.openHome(c, c.session.userId, c.me.name, c.me.avatar)).catch((e) => toast(message(e), 'err'));

import { received } from '../talk/chon.ts';
/** 어느 탭에서나 여는 설정과 내 QR */
export const openMySettings = () => {
  if (!client) return; const c = client; if (!location.hash.startsWith('#/friends')) { location.hash = '#/settings'; return; }
  const go = (fn: () => Promise<unknown>) => async () => { m.close(); await fn(); }; // 친구 탭의 톱니바퀴는 짧은 메뉴 먼저
  const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '친구 메뉴'), menuRow('멀티프로필', go(async () => (await import('../talk/multi.ts')).openMulti(c))), menuRow('목록 편집', go(async () => (await import('../talk/friend-edit.ts')).openEdit(c))), menuRow('기념일', go(async () => { location.hash = '#/anniv'; })), menuRow('이름 옆 표시', go(async () => openMarks(c))),
    menuRow('친구 관리', go(async () => { (await import('./settings.ts')).openFriendSettings(c); })), menuRow('전체 설정', go(async () => { location.hash = '#/settings'; }))), { label: '친구 메뉴' });
};
export const openMyCode = () => { const c = client; if (c) void import('../talk/new-chat.ts').then((x) => x.openAddFriend(c)); }; // 내 QR은 친구 추가 화면 가운데에

/** 연락처에서 찾았고 아직 친구가 아닌 회원 수 (친구 탭 숫자) */
export const bookCount = (c: MatrixClient) => { try { const d = friendsOf(c), no = blockedOf(c); return Object.keys((JSON.parse(localStorage.getItem(`kkb-sync:${c.session.userId}`) ?? '{}') as { hits?: object }).hits ?? {}).filter((id) => !d.friends[id] && !no.includes(id) && !d.skip?.includes(id)).length; } catch { return 0; } };
const byAdded = () => { try { return localStorage.getItem('kkb-fsort') === 'added'; } catch { return false; } };
const sortBy = <T extends { id: string }>(l: T[], d: ReturnType<typeof friendsOf>) => byAdded() ? [...l].sort((a, b) => (d.friends[b.id]?.added ?? 0) - (d.friends[a.id]?.added ?? 0)) : l;
export function friendsPage(): Page {
  let preset = (new URLSearchParams(location.hash.split('?')[1] ?? '').get('add') ?? '').slice(0, 255); // 친구가 보낸 링크로 들어오면 아이디를 채운다
  const search = h('input', { class: 'inp talk-find', type: 'search', 'aria-label': '친구 찾기', placeholder: '이름이나 아이디로 찾기', autocomplete: 'off' }), people = h('div', {});
  const pickBook = async () => { const c = client; if (c) (await import('../talk/phonebook.ts')).openPhonebook(c, true); };
  const book = h('div', {}), widgets = h('div', {}); let bookFor = ''; void import('../ui/widgets.ts').then((m) => widgets.append(m.widgetBoard('friends')), () => {});
  const top = h('div', {}); let topFor = ''; // 친구 탭 위쪽 추천 친구(한 번 만들어 두고 10분마다 새로) // 내 연락처 목록은 한 번 만들어 두고 연락처를 다시 맞추면 스스로 고친다
  const tools = [findTool(search, '친구 찾기', () => search.dispatchEvent(new Event('input'))), iconBtn(icUserPlus, '친구 추가', () => { if (client) openAddFriend(client); })], ad = adTop(0);
  const shut = new Set(['hidden', 'blocked']); // 접어 둔 묶음
  const part = (key: string, title: string, ...body: (HTMLElement | null)[]) => {
    const d = h('details', { class: 'k-part', open: !shut.has(key) }, h('summary', {}, title), ...body);
    d.addEventListener('toggle', () => { if (d.open) shut.delete(key); else shut.add(key); }); return d;
  };
  const page = talkPage('친구', (c) => {
    if (bookFor !== c.session.userId) { bookFor = c.session.userId; void import('../talk/phone-sync.ts').then((x) => set(book, x.bookSection(c, () => void pickBook()))); }
    if (preset) { openAddFriend(c, preset); preset = ''; }
    if (topFor !== c.session.userId) { topFor = c.session.userId; void import('../talk/suggest.ts').then((x) => { void x.topSuggest(c, top); x.askShowAll(c); }); }
    const me = c.session.userId, friends = new Map<string, { name: string; avatar?: string }>();
    for (const r of c.rooms.values()) if (!r.invite) for (const id of others(r, me)) friends.set(id, r.members[id]!);
    const data = friendsOf(c), blocked = blockedOf(c), names = new Map([...friends].map(([id, f]) => [id, f.name]));
    const row = (id: string, name: string, small: string) => {
      const b = h('button', { type: 'button', class: 'talk-row btn', onclick: () => openPerson(c, id, names.get(id) ?? name, friends.get(id)?.avatar) }, avatar(name, friends.get(id)?.avatar, id), h('span', { class: 'talk-row__t' }, h('b', { class: 'fd-name' }, h('span', {}, raw(name)), ...sideOf(c, id), h('span', { class: 'talk-kind', 'data-k': 'one' }, raw(shortId(id, me)))), h('small', {}, small ? raw(small) : '상태 메시지가 없어요')));
      b.className = 'talk-row'; if (blocked.includes(id)) return h('li', {}, b);
      const go = h('button', { type: 'button', class: 'btn btn--sm', 'aria-label': tr('{0}님과 대화').replace('{0}', name), onclick: async () => { go.disabled = true; try { location.hash = roomHref(await c.openDm(id)); } catch (e) { toast(message(e), 'err'); go.disabled = false; } } }, '대화');
      return h('li', { class: 'ly-pal' }, b, go);
    };
    const drawList = () => {
      const q = search.value.replace(/\s+/g, '').toLowerCase(), fits = (id: string, name: string) => !q || name.replace(/\s+/g, '').toLowerCase().includes(q) || id.includes(q) || shortId(id, me).includes(q);
      const mine = friendList(data, names, blocked).filter((f) => fits(f.id, f.name));
      const met = [...friends].filter(([id, f]) => !data.friends[id] && !blocked.includes(id) && fits(id, f.name)).sort((a, b) => a[1].name.localeCompare(b[1].name, 'ko'));
      const maybe = q ? [] : maybeFriends(c), bookN = q ? 0 : bookCount(c);
      const hidden = Object.entries(data.friends).filter(([id, f]) => f.hidden && !blocked.includes(id));
      const favs = mine.filter((f) => f.fav), rest = sortBy(mine.filter((f) => !f.fav), data), rowsOf = (list: typeof mine) => h('ul', { class: 'talk-list' }, ...list.map((f) => row(f.id, f.name, peek(c, f.id).status ?? ''))), fresh = q ? [] : mine.filter((f) => peek(c, f.id).at);
      const asks = q ? 0 : received(c).length;
      set(people, asks ? h('a', { class: 'talk-chon-ask', href: '#/story', onclick: (e: Event) => { e.preventDefault(); void import('./story.ts').then((x) => { x.showChonAsks(); location.hash = '#/story'; }); } }, h('b', {}, '1촌 신청'), h('span', { class: 'talk-badge' }, String(asks)), h('i', { class: 'go', 'aria-hidden': 'true' })) : null, fresh.length ? part('news', `업데이트한 프로필 ${fresh.length}`, h('div', { class: 'k-news' }, ...fresh.map((f) => h('button', { type: 'button', onclick: () => openPerson(c, f.id, f.name, friends.get(f.id)?.avatar) }, avatar(f.name, friends.get(f.id)?.avatar, f.id), h('span', {}, raw(f.name)))))) : null, favs.length ? part('fav', `즐겨찾기 ${favs.length}`, rowsOf(favs)) : null, q ? null : news(), part('all', `친구 ${rest.length}`, rest.length > 1 && !q ? h('div', { class: 'k-sort', role: 'group', 'aria-label': '친구 순서' }, ...([['name', '가나다순'], ['added', '추가순']] as const).map(([k, n]) => h('button', { type: 'button', 'aria-pressed': String((byAdded() ? 'added' : 'name') === k), onclick: () => { localStorage.setItem('kkb-fsort', k); drawList(); } }, n))) : null, rest.length ? rowsOf(rest) : q ? h('p', { class: 'muted' }, '찾는 친구가 없어요.') : h('div', { class: 'talk-hello' }, h('p', {}, favs.length ? '다른 친구도 불러 보세요.' : '친구를 추가하면 여기에 모여요.'), actBtn('친구 추가', 'btn--sm', async () => openAddFriend(c)))),
        q ? null : top,
        !q ? h('ul', { class: 'talk-list' }, h('li', {}, h('button', { class: 'talk-row', type: 'button', onclick: () => void import('../talk/suggest.ts').then((x) => x.openSuggest(c)) }, h('span', { class: 'talk-short', 'aria-hidden': 'true' }, '+'), h('span', { class: 'talk-row__t' }, h('b', {}, maybe.length + bookN ? tr('추천 친구 더 보기 ({0})').replace('{0}', String(maybe.length + bookN)) : '추천 친구 더 보기'), h('small', {}, bookN ? tr('연락처에 있는 친구 {0}명').replace('{0}', String(bookN)) : maybe.length ? tr(maybe[0]!.why) : '숨기거나 지운 친구도 다시 추가할 수 있어요'))))) : null,
        met.length ? part('met', `대화한 사람 ${met.length}`, h('ul', { class: 'talk-list' }, ...met.map(([id, f]) => row(id, f.name, peek(c, id).status ?? '')))) : null,
        hidden.length ? part('hidden', `숨긴 친구 ${hidden.length}`, h('ul', { class: 'talk-list' }, ...hidden.map(([id, f]) => row(id, f.name ?? names.get(id) ?? id, peek(c, id).status ?? '')))) : null,
        blocked.length ? part('blocked', `차단한 사람 ${blocked.length}`, h('ul', { class: 'talk-list' }, ...blocked.map((id) => h('li', { class: 'talk-row' }, h('span', { class: 'talk-row__t' }, h('b', {}, raw(shortId(id, me)))), actBtn('차단 풀기', 'btn--sm btn--ghost', async () => { if (await (await import('../talk/people.ts')).blockPerson(c, id, false)) toast('차단을 풀었어요'); }))))) : null);
    };
    const club = (r: Room) => /^(board|market)$/.test(kindOf(r)), work = (r: Room) => kindOf(r) === 'work';
    const invited = (f: (r: Room) => boolean) => [...c.rooms.values()].filter((r) => r.invite && f(r)).length;
    const line = (ic: () => SVGElement, label: string, go: () => unknown) => h('li', {}, h('button', { class: 'talk-row', type: 'button', onclick: () => void go() }, h('span', { class: 'talk-short' }, ic()), h('span', { class: 'talk-row__t' }, h('b', {}, label))));
    /** 받은 초대와 이달 생일 */
    function news() {
      const clubs = invited((r) => isSpace(r) || club(r)), jobs = invited(work), stories = invited((r) => !isSpace(r) && !isChat(r) && !club(r) && !work(r));
      return h('ul', { class: 'talk-list' }, clubs ? line(icPeople, `커뮤니티 초대 ${clubs}개`, () => { location.hash = '#/club'; }) : null, jobs ? line(icPeople, `업무 공간 초대 ${jobs}개`, () => { location.hash = '#/work'; }) : null, stories ? line(icStory, `스토리 초대 ${stories}개`, () => { location.hash = '#/story'; }) : null);
    }
    const more = part('more', '함께 쓰기', h('ul', { class: 'talk-list' }, routeOn('#/ai') ? h('li', {}, h('a', { class: 'talk-row', href: '#/ai' }, h('span', { class: 'talk-short', 'aria-hidden': 'true' }, 'AI'), h('span', { class: 'talk-row__t' }, h('b', {}, '까까바 AI'), h('small', {}, 'AI가 답해요. 앱 쓰는 법, 포인트, 메뉴를 물어보세요')))) : null,
      line(icStore, '가게 톡과 오늘의 특가', () => { location.hash = '#/shops'; }), line(icGift, '생일·기념일과 축하 카드', () => { location.hash = '#/anniv'; })), widgets);
    search.oninput = drawList; drawList();
    const hello = h('div', {}); void import('../talk/likes-ui.ts').then((x) => { const a = x.askLikes(); if (a) hello.append(a); }).catch(() => {});
    const n = Object.keys(data.friends).length, lead = h('div', { class: 'ly ly-pals' }, h('p', { class: 'muted' }, tr('친구 {0}명 · 아이디나 QR로 친구를 더해요.').replace('{0}', fmtNum(n))), h('div', { class: 'ly-two' }, h('button', { type: 'button', class: 'btn', onclick: () => openAddFriend(c, '', 'id') }, '아이디로 추가'), h('button', { type: 'button', class: 'btn btn--line', onclick: () => openAddFriend(c, '', 'qr') }, 'QR로 추가')));
    return [lead, search, people, h('ul', { class: 'talk-list fd-me' }, h('li', {}, h('button', { class: 'talk-row', type: 'button', onclick: () => openProfile(c) }, avatar(c.me.name, c.me.avatar, me), h('span', { class: 'talk-row__t' }, h('b', { class: 'fd-name' }, h('span', {}, raw(c.me.name)), markRow(c, me)), h('small', {}, c.me.avatar ? '내 프로필 보기' : '프로필 사진을 넣어 주세요'))))), book, more, ad, hello].filter((x): x is HTMLElement => !!x);
  });
  const timer = setInterval(() => { if (!document.hidden) paint(); }, 30000);
  return { ...page, tools, dispose: () => { clearInterval(timer); page.dispose?.(); } };
}
