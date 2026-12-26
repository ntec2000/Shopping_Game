/** 커뮤니티 첫 화면: 소식·게시판·채팅·일정·사진·회원·운영을 한곳에서 (화면은 club.ts가 연다) */
import { h, set, raw, toast, locale } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { avatar, paint, roomHref, time, txnId } from '../talk/session.ts';
import { SHARED, isChat, kindOf, stateOf, statesOf, roomTitle, type MatrixClient, type Room } from '../talk/matrix.ts';
import { board } from '../talk/kit/community.ts';
import { KitError } from '../talk/kit/errors.ts';
import { relOf } from '../talk/kit/event.ts';
import { ROOM_EVENT } from '../talk/app/calendar.ts';
import { courseProgress } from '../talk/app/blog.ts';
import { ANNOUNCE, announceAll, autoBadges, activityScore, channelMeta, CHANNEL, clubBoard, findMembers, FLAIR, setFlair, GUIDES, linkGroups, MEMBER_CARD, memberCard, ONBOARD, onboardSetup, readJoinAnswer, topics, topicStart, visibleChannels, type ChannelKind, type Flair } from '../talk/app/community2.ts';
import { boardCard, nameOf, photoGrid, postCard, who } from './post-card.ts';
import { albumPhotos, CLUB, CLUB_ALBUM, isFull, readClub, sortMembers, SORTS, starter, type Sort } from '../talk/app/club3.ts';
import { boardEvents, guidesOf, noticesOf, READ, write } from './board.ts';
import { ageLabel, editClub, editTags, inviteLink, openInvite } from './club-info.ts';
import { canPlan, makePlan, planCard, plansOf, sendCode } from './club-plans.ts';
import { openSide } from './side-chat.ts';
import { forum, isSquare } from './forum.ts';
import { fileRow, filesOf } from './post-tools.ts';
import { accept, action, addBoard, AUTOMOD, confirmAction, dialog, events, field, href, power, record, roomId, photoInput, safeText, str, strings, uploadPhotos, userId } from './club.ts';

const TABS = [['home', '소식'], ['boards', '게시판'], ['chats', '채팅'], ['plans', '일정'], ['photos', '사진'], ['files', '파일'], ['members', '회원'], ['admin', '운영']] as const;
type Tab = (typeof TABS)[number][0];
const KINDS: [ChannelKind, string][] = [['text', '자유 게시판'], ['notice', '공지 (운영진만 글쓰기)'], ['forum', '주제별 게시판 (꼬리표로 나누기)'], ['market', '중고 장터']];
const KIND_NAME: Record<string, string> = { text: '게시판', notice: '공지', forum: '주제별', market: '장터' };

const flairs = (space: Room): { list: Flair[]; users: Record<string, string> } => {
  const s = stateOf(space, FLAIR), list = (Array.isArray(s.list) ? s.list : []).map(record).filter((x) => str(x.id) && str(x.label)).map((x) => ({ id: str(x.id, 20), label: str(x.label, 12), emoji: str(x.emoji, 8), self: x.self === true })).slice(0, 20);
  return { list, users: Object.fromEntries(Object.entries(record(s.users)).filter((x): x is [string, string] => typeof x[1] === 'string')) };
};
const cardsOf = (space: Room) => {
  const m = new Map<string, ReturnType<typeof memberCard> & { user: string; flair: string }>();
  for (const e of events(space).filter((x) => x.type === MEMBER_CARD && !x.redacted).sort((a, b) => a.origin_server_ts - b.origin_server_ts))
    if (space.members[e.sender]?.membership === 'join') m.set(e.sender, { ...memberCard(str(e.content.intro, 120), strings(e.content.interests, 10), e.content.listed === true), user: e.sender, flair: str(e.content.flair, 20) });
  return m;
};
/** 운영진이 준 이름표가 먼저, 없으면 본인이 고른 것 */
export function flairOf(space: Room, user: string) {
  const { list, users } = flairs(space); if (!list.length) return '';
  const f = list.find((x) => x.id === users[user]) ?? list.find((x) => x.self && x.id === cardsOf(space).get(user)?.flair);
  return f ? `${f.emoji} ${f.label}`.trim() : '';
}
const joinedCount = (r: Room) => Object.values(r.members).filter((m) => m.membership === 'join').length;
const metaOf = (r: Room) => { const m = record(stateOf(r, CHANNEL)), market = kindOf(r) === 'market'; return { kind: (market ? 'market' : str(m.kind) || 'text') as ChannelKind, minRole: typeof m.minRole === 'number' ? m.minRole : 0, tags: strings(m.tags, 20) }; };
const badge = (n: number) => n ? h('span', { class: 'talk-badge' }, String(Math.min(n, 999))) : null;
const empty = (text: string) => h('p', { class: 'bd-empty' }, text);
const joining = new Set<string>();

export function clubHome(attend?: string) {
  let tab: Tab = attend ? 'plans' : 'home', sort: Sort = 'role', album = '';
  const query = field('이름이나 관심사로 회원 찾기', 30), wall = forum();
  return (c: MatrixClient, r: Room): HTMLElement[] => {
    const me = c.session.userId, admin = power(r, me) >= 50, server = me.split(':').slice(1).join(':'), o = stateOf(r, ONBOARD), info = readClub(stateOf(r, CLUB)), face = str(stateOf(r, 'm.room.avatar').url, 300);
    const childIds = statesOf(r, 'm.space.child').filter((x) => roomId(x.state_key) && strings(x.content.via).length).map((x) => x.state_key);
    const agreed = admin || r.mine.get(ONBOARD)?.agreed === true || !strings(o.rules, 10).length && !strings(o.questions, 3).length && !info.ageMin && !info.ageMax;
    const name = str(r.title, 50) || '커뮤니티';
    if (!agreed) return [h('div', { class: 'club bd' }, h('h2', {}, raw(name)), h('p', {}, '가입 규칙을 확인하면 글을 볼 수 있어요.'), action('가입 규칙 확인', () => accept(c, r)))];
    // 커뮤니티에 이어진 방의 초대는 따로 누르지 않아도 받는다
    for (const id of childIds) if ((!c.rooms.has(id) || c.rooms.get(id)?.invite) && !joining.has(id)) { // 모임 회원이면 들어갈 수 있는 게시판(공개 게시판)도 바로 들어간다
       joining.add(id); void c.join(id).catch(() => { joining.delete(id); }); }
    const rooms = childIds.map((id) => c.rooms.get(id)).filter((x): x is Room => !!x && !x.encrypted && !x.invite);
    const channels = visibleChannels(rooms.filter((x) => ['board', 'market'].includes(kindOf(x))).map((room) => ({ room, meta: metaOf(room) })), power(r, me));
    const boards = channels.filter((x) => x.meta.kind !== 'market').map((x) => x.room), chats = rooms.filter(isChat);
    const feed = boards.flatMap((room) => {
      const evs = boardEvents(room), byId = new Map(evs.map((e) => [e.event_id, e]));
      return board(evs, noticesOf(room, evs)).map((p) => ({ room, evs, p, e: byId.get(p.id)! }));
    }).sort((a, b) => Number(b.p.pinned) - Number(a.p.pinned) || b.p.ts - a.p.ts);
    const plans = plansOf(boards), planCards = (list: typeof plans) => list.map((p) => planCard(c, r, p));
    if (attend) { // 출석 QR로 들어온 때 한 번만 보낸다
      const [, code = '', ...rest] = attend.split('.'), p = plans.find((x) => x.id === rest.join('.'));
      if (p) { attend = undefined; history.replaceState(null, '', href('club', r.id)); void sendCode(c, p, code).catch((e: unknown) => toast(e instanceof Error ? e.message : '출석을 보내지 못했어요.', 'err')); }
    }
    const writable = boards.filter((x) => metaOf(x).kind !== 'notice' || power(x, me) >= 50);

    const root = h('div', { class: 'club bd' }, h('header', { class: 'bd-cover' }, avatar(name, face || undefined, r.id), h('div', {}, h('h2', {}, raw(name)), h('small', {}, `회원 ${joinedCount(r)}명 · 글 ${feed.length}개`)), action('초대', async () => { invite(c, r, childIds, admin); })));
    if (admin || !isSquare(r.id)) root.append(h('nav', { class: 'pc-pills', 'aria-label': '커뮤니티 메뉴' }, ...TABS.filter(([k]) => (k !== 'admin' || admin) && (k !== 'chats' || chats.length || admin)).map(([k, label]) => h('button', { type: 'button', 'aria-pressed': String(k === tab), onclick: (ev: Event) => { const x = (ev.currentTarget as HTMLElement).parentElement?.scrollLeft ?? 0; tab = k; paint(); const nav = document.querySelector('.bd-cover + .pc-pills'); if (nav) { nav.scrollLeft = x; nav.querySelector('[aria-pressed=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); } } }, label, k === 'admin' ? badge(Object.values(r.members).filter((m) => m.membership === 'knock').length) : null))));

    if (tab === 'home' && isSquare(r.id)) { root.append(wall(c, boards, r, boards)); root.classList.add('is-forum'); return [root]; }
    if (tab === 'home') {
      const facts = [info.topic, info.area, ageLabel(info), info.cap ? `정원 ${info.cap}명` : ''].filter(Boolean), people = Object.keys(r.members).filter((u) => r.members[u]!.membership === 'join').sort((a, b) => power(r, b) - power(r, a)).slice(0, 6);
      root.append(h('section', { class: 'bd-about' }, facts.length ? h('p', { class: 'pc-tags' }, ...facts.map((x) => h('span', {}, x))) : null, info.intro ? h('p', {}, raw(info.intro)) : admin ? action('모임 소개 쓰기', async () => { await editClub(c, r); }) : null,
        h('button', { type: 'button', class: 'bd-faces', 'aria-label': '회원 보기', onclick: () => { tab = 'members'; paint(); } }, ...people.map((u) => avatar(nameOf(r, u), r.members[u]?.avatar, u)), h('small', {}, `${joinedCount(r)}명`))));
      const joinedAt = r.state.get(`m.room.member|${me}`)?.origin_server_ts ?? 0, todo = starter({ photo: !!c.me.avatar, intro: !!cardsOf(r).get(me)?.intro, post: feed.some((x) => x.p.sender === me) }).filter(([, done]) => !done);
      if (!admin && todo.length && Date.now() - joinedAt < 14 * 86_400_000) root.append(h('section', { class: 'bd-hello' }, info.welcome ? h('b', {}, raw(info.welcome)) : h('b', {}, '반가워요! 먼저 이것부터 해 볼까요?'), ...todo.map(([label]) => h('p', {}, label))));
      if (plans[0]) root.append(h('h3', {}, '다가오는 일정'), ...planCards(plans.slice(0, 1)));
      const call = events(r).filter((e) => e.type === 'm.room.message' && !e.redacted && e.content[ANNOUNCE] === true && power(r, e.sender) >= 50).at(-1);
      if (call) root.append(h('p', { class: 'bd-call' }, h('b', {}, '전체 공지'), raw(str(call.content.body, 1000).replace(/^📢 /, '')), h('small', {}, time(call.origin_server_ts))));
      const guides = guidesOf(stateOf(r, GUIDES));
      if (guides.length) {
        const read = [...new Set(rooms.flatMap((x) => strings(x.mine.get(READ)?.ids, 1000)))];
        root.append(h('div', { class: 'bd-guides' }, ...guides.map((g) => {
          const p = courseProgress({ id: g.title, title: g.title, lessons: g.items.map((x) => x.split('|')[1] ?? '') }, read), b = action(g.title, async () => { openGuide(c, g, read); });
          b.append(h('small', {}, `${p.done}/${p.total} 읽음`), h('progress', { max: 100, value: p.pct, 'aria-hidden': 'true' })); return b;
        })));
      }
      if (writable.length) root.append(h('button', { type: 'button', class: 'bd-write', onclick: () => { void write(c, writable).catch(() => toast('글쓰기를 열지 못했어요.', 'err')); } }, avatar(c.me.name, c.me.avatar, me), h('span', {}, '새 소식을 남겨 보세요')));
      root.append(h('div', { class: 'pc-list' }, ...(feed.length ? feed.slice(0, 50).map(({ room, evs, p, e }) => postCard(c, room, e, evs, { ...boardCard(e), href: href('board', room.id, p.id), pinned: p.pinned, where: boards.length > 1 ? str(room.title, 40) : '', flair: flairOf(r, p.sender), onTag: () => { location.hash = href('board', room.id); } })) : [empty('아직 글이 없어요. 첫 소식을 남겨 보세요.')])));
      const old = boards.filter((x) => x.prev); if (old.length) root.append(action('지난 글 더 불러오기', async () => { await Promise.all(old.map((x) => c.older(x))); }));
    }

    if (tab === 'boards') {
      root.append(h('ul', { class: 'talk-list' }, ...channels.map(({ room, meta }) => {
        const last = feed.filter((x) => x.room === room).sort((a, b) => b.p.ts - a.p.ts)[0];
        return h('li', {}, h('a', { class: 'talk-row', href: href('board', room.id) }, avatar(str(room.title, 80), undefined, room.id), h('span', { class: 'talk-row__t' }, h('b', {}, raw(str(room.title, 80) || '게시판')), h('small', {}, last ? raw(last.p.title) : KIND_NAME[meta.kind] ?? '게시판')), h('span', { class: 'talk-row__m' }, h('small', {}, last ? time(last.p.ts) : ''), badge(room.unread))));
      })));
      if (admin) root.append(action('게시판 추가', async () => {
        const n = field('게시판 이름', 60), kind = h('select', { 'aria-label': '게시판 종류' }, ...KINDS.map(([k, label]) => h('option', { value: k }, label))), tags = field('꼬리표 (쉼표로 구분, 주제별 게시판만)', 200);
        const role = h('select', { 'aria-label': '볼 수 있는 사람' }, h('option', { value: 0 }, '모든 회원'), h('option', { value: 50 }, '운영진만'));
        dialog('게시판 추가', [n, kind, tags, role], async () => {
          if (!n.value.trim()) throw new KitError('required', '이름을 넣어 주세요.');
          await addBoard(c, r.id, safeText(r, me, n.value), kind.value === 'market' ? 'market' : 'board', channelMeta(kind.value as ChannelKind, Number(role.value), tags.value.split(',')));
        });
      }));
    }

    if (tab === 'chats') {
      root.append(h('ul', { class: 'talk-list' }, ...chats.map((x) => h('li', {}, h('a', { class: 'talk-row', href: roomHref(x.id) }, avatar(roomTitle(x, me), undefined, x.id), h('span', { class: 'talk-row__t' }, h('b', {}, raw(roomTitle(x, me).slice(0, 80))), h('small', {}, raw(str(x.msgs.at(-1)?.body, 80)))), h('span', { class: 'talk-row__m' }, badge(x.unread)))))));
      if (!chats.length) root.append(empty('모임에서 쓰는 단체 채팅방을 여기에 묶을 수 있어요.'));
      const tie = (id: string) => c.setState(r.id, 'm.space.child', { via: [server], order: 'chat' }, id);
      if (admin) root.append(action('채팅방 만들기', async () => {
        const n = field('채팅방 이름', 60);
        dialog('채팅방 만들기', [n], async () => { if (!n.value.trim()) throw new KitError('required', '이름을 넣어 주세요.'); await tie(await c.openGroup(safeText(r, me, n.value), Object.keys(r.members).filter((u) => u !== me && r.members[u]!.membership === 'join').slice(0, 100))); });
      }), action('소모임 만들기', async () => {
        const n = field('소모임 이름 (예: 토요 등산조)', 60), checks = Object.entries(r.members).filter(([u, m]) => u !== me && m.membership === 'join').slice(0, 300).map(([u, m]) => ({ u, el: h('input', { type: 'checkbox' }), name: (m.name || u).slice(0, 50) }));
        dialog('소모임 만들기', [n, h('p', { class: 'muted' }, '고른 회원만 들어오는 대화방이에요.'), ...checks.map((k) => h('label', {}, k.el, raw(k.name)))], async () => {
          const who = checks.filter((k) => k.el.checked).map((k) => k.u); if (!n.value.trim()) throw new KitError('required', '이름을 넣어 주세요.'); if (!who.length) throw new KitError('required', '회원을 한 명 이상 골라 주세요.');
          await tie(await c.openGroup(safeText(r, me, n.value), who));
        });
      }), action('내 단체방 묶기', async () => {
        const checks = [...c.rooms.values()].filter((x) => !x.invite && !x.encrypted && isChat(x) && !childIds.includes(x.id) && joinedCount(x) > 2 && power(x, me) >= 50).map((x) => ({ x, el: h('input', { type: 'checkbox', 'aria-label': roomTitle(x, me) }) }));
        dialog('내 단체방 묶기', checks.length ? checks.map((k) => h('label', {}, k.el, raw(roomTitle(k.x, me)))) : [h('p', {}, '내가 방장인 단체방이 없어요.')], async () => {
          const add = checks.filter((k) => k.el.checked).map((k) => k.x.id); linkGroups(childIds, add); for (const id of add) await tie(id);
        });
      }));
    }

    if (tab === 'plans') {
      if (canPlan(boards, me)) root.append(action('일정 만들기', async () => { makePlan(c, r, boards); }));
      root.append(...(plans.length ? planCards(plans) : [empty('다가오는 일정이 없어요.')]));
    }

    if (tab === 'photos') {
      const albums = boards.flatMap((room) => albumPhotos(events(room)).map((a) => ({ ...a, room }))).sort((a, b) => b.ts - a.ts), names = [...new Set(albums.map((a) => a.name))], day = (ts: number) => new Date(ts).toLocaleDateString(locale(), { year: 'numeric', month: 'long', day: 'numeric' });
      if (writable.length) root.append(action('앨범에 사진 올리기', async () => {
        const n = field('앨범 이름 (예: 봄 소풍)', 30), file = photoInput(); n.value = album;
        dialog('앨범에 사진 올리기', [n, ...(names.length ? [h('div', { class: 'pc-pills' }, ...names.slice(0, 10).map((x) => h('button', { type: 'button', onclick: () => { n.value = x; } }, raw(x))))] : []), file, h('p', {}, '한 번에 10장까지예요. 위치 정보는 지우고 올려요. 다른 사람 얼굴이 나온 사진은 먼저 물어봐 주세요.')], async () => {
          const room = writable[0]!, label = safeText(room, me, n.value).trim(); if (!label || !file.files?.length) throw new KitError('required', '앨범 이름과 사진을 넣어 주세요.');
          await c.event(room.id, CLUB_ALBUM, { [CLUB_ALBUM]: { name: label, photos: await uploadPhotos(c, room, file) } }, txnId());
        });
      }));
      if (names.length) root.append(h('div', { class: 'pc-pills' }, ...['', ...names].map((x) => h('button', { type: 'button', 'aria-pressed': String(album === x), onclick: () => { album = x; paint(); } }, x ? raw(x) : '모든 사진'))));
      const shots = [...(album ? [] : feed.filter((x) => boardCard(x.e).photos.length).map((x) => ({ ts: x.p.ts, urls: [...boardCard(x.e).photos], to: href('board', x.room.id, x.p.id), remove: null as HTMLElement | null }))),
        ...albums.filter((a) => !album || a.name === album).map((a) => ({ ts: a.ts, urls: a.photos, to: '', remove: a.user === me || power(a.room, me) >= 50 ? action('묶음 지우기', async () => confirmAction('이 사진 묶음을 지울까요?', async () => { await c.remove(a.room.id, a.id, txnId()); })) : null }))].sort((a, b) => b.ts - a.ts).slice(0, 60);
      let last = ''; for (const x of shots) { const d = day(x.ts); if (d !== last) { last = d; root.append(h('h3', {}, raw(d))); } root.append(h('div', { class: 'bd-photos' }, ...x.urls.map((url) => photoGrid(c, [url], x.to || undefined)).filter((g) => !!g))); if (x.remove) root.append(x.remove); }
      if (!shots.length) root.append(empty('글에 올린 사진이 여기에 모여요.'));
    }

    if (tab === 'files') {
      const list = feed.flatMap((x) => filesOf(x.e).map((f) => ({ f, x }))).sort((a, b) => b.x.p.ts - a.x.p.ts).slice(0, 100);
      root.append(...(list.length ? list.map(({ f, x }) => h('div', { class: 'pt-files' }, fileRow(c, f), h('a', { class: 'btn btn--ghost', href: href('board', x.room.id, x.p.id) }, raw(x.p.title.slice(0, 40))))) : [empty('글에 붙인 문서와 파일이 여기에 모여요.')]));
    }

    if (tab === 'members') {
      const all = boards.flatMap((x) => events(x)).filter((e) => !e.redacted), msgs = all.filter((e) => e.type === 'm.room.message'), byId = new Map(msgs.map((e) => [e.event_id, e]));
      const cards = cardsOf(r), members = Object.keys(r.members).filter((u) => r.members[u]!.membership === 'join'), week = clubBoard(msgs.map((e) => ({ user: e.sender, value: relOf(e).rel_type ? 1 : 3, at: e.origin_server_ts })), members, Date.now());
      if (week.rows.length) root.append(h('section', { class: 'bd-week' }, h('h3', {}, '이번 주 활발한 회원'), ...week.rows.slice(0, 3).map((x) => h('p', {}, h('b', {}, `${x.rank}`), raw(nameOf(r, x.user)), h('small', {}, `활동 ${x.value}`))), h('small', {}, '글 3점, 댓글 1점이에요. 포인트나 보상으로 바뀌지 않아요.')));
      const box = h('ul', { class: 'bd-members' }), show = () => {
        const q = query.value.trim().toLowerCase(), hit = new Set(findMembers([...cards.values()], { text: q }).map((x) => x.user));
        set(box, ...sortMembers(members.filter((u) => !q || hit.has(u) || nameOf(r, u).toLowerCase().includes(q) || cards.get(u)?.listed && cards.get(u)!.interests.some((i) => i.toLowerCase().includes(q))).map((u) => { const own = msgs.filter((e) => e.sender === u); return { u, name: nameOf(r, u), power: power(r, u), joined: r.state.get(`m.room.member|${u}`)?.origin_server_ts ?? 0, posts: own.length, last: own.at(-1)?.origin_server_ts ?? 0 }; }), sort).slice(0, 200).map(({ u, last }) => {
          const own = msgs.filter((e) => e.sender === u && Date.now() - e.origin_server_ts < 30 * 86_400_000), at = r.state.get(`m.room.member|${u}`)?.origin_server_ts ?? Date.now(), card = cards.get(u), score = activityScore(all, u), mark = flairOf(r, u);
          const badges = autoBadges(at, own.length, own.filter((e) => { const p = byId.get(relOf(e).event_id ?? ''); return relOf(e).rel_type === 'm.thread' && !!p && p.sender !== u; }).length, Date.now());
          const row = h('li', {}, who(r, u, power(r, u) >= 100 ? '모임장 ' : power(r, u) >= 50 ? '운영진 ' : null, mark ? h('em', {}, raw(mark)) : null, ...badges, score ? ` 추천 ${score}` : null, ['last', 'quiet'].includes(sort) ? last ? raw(` ${time(last)}`) : ' 아직 글이 없어요' : null), card?.listed ? h('p', {}, raw([card.intro, card.interests.map((x) => `#${x}`).join(' ')].filter(Boolean).join(' '))) : null);
          if (u !== me) row.append(action('1:1 대화', async () => { location.hash = roomHref(await c.openDm(u)); }));
          if (admin && u !== me && power(r, me) > power(r, u)) row.append(action('내보내기', async () => confirmAction(`${nameOf(r, u)} 님을 모임과 모든 게시판에서 내보낼까요?`, async () => { for (const id of [...childIds, r.id]) { const x = c.rooms.get(id); if (x && /^(join|invite)$/.test(x.members[u]?.membership ?? '') && power(x, me) > power(x, u)) await c.ban(id, u); } toast('내보냈어요.'); })));
          if (admin && u !== me) row.append(action('이름표', async () => {
            const { list, users } = flairs(r); if (!list.length) throw new KitError('required', '운영 탭에서 이름표를 먼저 만들어 주세요.');
            const sel = h('select', { 'aria-label': '이름표' }, h('option', { value: '' }, '없음'), ...list.map((f) => h('option', { value: f.id }, raw(`${f.emoji} ${f.label}`))));
            dialog('이름표 주기', [sel], async () => { await c.setState(r.id, FLAIR, setFlair({ list, users }, u, sel.value || null, me, power(r, me))); });
          }));
          return row;
        }));
      };
      const order = h('select', { 'aria-label': '회원 정렬' }, ...Object.entries(SORTS).map(([k, label]) => h('option', { value: k }, label))); order.value = sort; order.onchange = () => { sort = order.value as Sort; show(); };
      query.oninput = show; show();
      root.append(query, order, action('내 소개 쓰기', async () => {
        const old = cards.get(me), intro = field('소개', 120), tags = field('관심사 (쉼표로 구분)', 170), listed = h('input', { type: 'checkbox', 'aria-label': '회원 찾기에 표시' }), own = flairs(r).list.filter((f) => f.self), sel = h('select', { 'aria-label': '내 이름표' }, h('option', { value: '' }, '이름표 없음'), ...own.map((f) => h('option', { value: f.id }, raw(`${f.emoji} ${f.label}`))));
        intro.value = old?.intro ?? ''; tags.value = old?.interests.join(', ') ?? ''; listed.checked = old?.listed ?? true; sel.value = old?.flair ?? '';
        dialog('내 소개', [intro, tags, ...(own.length ? [sel] : []), h('label', {}, listed, '회원 찾기에 표시')], async () => { await c.event(r.id, MEMBER_CARD, { ...memberCard(safeText(r, me, intro.value), tags.value.split(','), listed.checked), ...(sel.value ? { flair: sel.value } : {}) }, txnId()); });
      }), box);
    }

    if (tab === 'admin' && admin) root.append(...manage(c, r, childIds));
    return [root];
  };
}

function openGuide(c: MatrixClient, g: { title: string; items: string[] }, read: readonly string[]) {
  const m = openModal(h('div', { class: 'sheet pc-menu' }, h('h2', {}, raw(g.title)), ...g.items.map((x, i) => {
    const [room = '', id = ''] = x.split('|'), r = c.rooms.get(room), e = r && events(r).find((v) => v.event_id === id && !v.redacted);
    return h('a', { class: 'btn btn--ghost', href: href('board', room, id), onclick: () => m.close() }, raw(`${i + 1}. `), e ? raw(boardCard(e).title ?? '') : '지난 글이에요', read.includes(id) ? h('small', {}, '읽음') : null);
  })), { label: '안내' });
}

function invite(c: MatrixClient, r: Room, children: readonly string[], admin: boolean) {
  if (!admin) { openInvite(r); return; }
  const input = field('회원 아이디 (@로 시작)', 401), known = new Map<string, string>();
  for (const x of c.rooms.values()) if (!x.invite && isChat(x)) for (const [u, m] of Object.entries(x.members)) if (m.membership === 'join' && u !== c.session.userId && !/^(join|invite)$/.test(r.members[u]?.membership ?? '')) known.set(u, m.name);
  const checks = [...known].slice(0, 100).map(([u, name]) => ({ u, name, el: h('input', { type: 'checkbox', 'aria-label': name }) }));
  dialog('회원 초대', [...(checks.length ? [h('div', { class: 'bd-pick' }, ...checks.map((x) => h('label', {}, x.el, raw(x.name))))] : []), input, ...inviteLink(r)], async () => {
    const list = checks.filter((x) => x.el.checked).map((x) => x.u), typed = input.value.trim();
    if (typed) { if (!userId(typed)) throw new KitError('address', '회원 아이디를 확인해 주세요.'); list.push(typed); }
    if (!list.length) throw new KitError('required', '초대할 사람을 골라 주세요.');
    for (const u of list) await inviteAll(c, r, children, u);
    toast('초대를 보냈어요.');
  });
}
/** 모임과 회원이 볼 수 있는 방에 함께 초대한다 */
async function inviteAll(c: MatrixClient, r: Room, children: readonly string[], u: string) {
  if (isFull(readClub(stateOf(r, CLUB)), joinedCount(r))) throw new KitError('limit', '정원이 찼어요. 모임 정보에서 정원을 먼저 늘려 주세요.');
  await c.invite(r.id, u);
  let missed = 0;
  for (const id of children) { const room = c.rooms.get(id); if (room && metaOf(room).minRole <= power(r, u) && !/^(join|invite)$/.test(room.members[u]?.membership ?? '')) await c.invite(id, u).catch(() => { missed++; }); }
  if (missed) toast(`방 ${missed}개에는 초대하지 못했어요. 그 방의 방장에게 부탁해 주세요.`, 'err');
}

function manage(c: MatrixClient, r: Room, children: readonly string[]): HTMLElement[] {
  const me = c.session.userId, o = stateOf(r, ONBOARD), out: HTMLElement[] = [], row = (label: string, note: string, fn: () => Promise<unknown>) => { const b = action(label, fn); b.className = 'bd-set'; b.append(h('small', {}, note)); return b; };
  for (const [u, m] of Object.entries(r.members)) if (m.membership === 'knock') {
    const reason = str(stateOf(r, 'm.room.member', u).reason, 1500), a = readJoinAnswer(reason);
    out.push(h('section', { class: 'club-panel' }, h('b', {}, raw(nameOf(r, u))), h('small', {}, '가입을 신청했어요'), h('p', {}, raw(a ? a.answers.join('\n') : reason)), action('받아 주기', async () => { await inviteAll(c, r, children, u); }), action('거절', async () => { await c.kick(r.id, u); })));
  }
  out.push(row('모임 정보', '이름, 소개, 동네, 나이, 정원, 사진', async () => { await editClub(c, r); }), row('대표 태그', '게시판 글을 나누는 말머리예요', async () => { await editTags(c, children.map((id) => c.rooms.get(id)).filter((x): x is Room => !!x && kindOf(x) === 'board')); }),
    row('전체 공지 보내기', '모임 첫 화면 맨 위에 보여요', async () => { const t = field('공지 내용', 1000, true); dialog('전체 공지', [t], async () => { await c.event(r.id, 'm.room.message', announceAll(safeText(r, me, t.value), power(r, me)), txnId()); }); }),
    row('가입 규칙과 질문', '처음 들어온 사람이 확인해요', async () => {
      const rules = field('규칙 (한 줄에 하나)', 2000, true), qs = field('가입 질문 (최대 3줄)', 300, true), tags = field('고를 관심사 (쉼표로 구분)', 400);
      rules.value = strings(o.rules, 10).join('\n'); qs.value = strings(o.questions, 3).join('\n'); tags.value = strings(o.interests, 30).join(', ');
      dialog('가입 규칙과 질문', [rules, qs, tags], async () => { await c.setState(r.id, ONBOARD, onboardSetup(rules.value.split('\n'), qs.value.split('\n'), tags.value.split(','))); });
    }),
    row('이름표 만들기', '회원 이름 옆에 붙는 표시예요', async () => {
      const { list, users } = flairs(r), label = field('이름표 (12자)', 12), emoji = field('그림 글자 하나', 8), self = h('input', { type: 'checkbox', 'aria-label': '회원이 직접 고를 수 있음' });
      dialog('이름표 만들기', [label, emoji, h('label', {}, self, '회원이 직접 고를 수 있음'), ...(list.length ? [h('p', {}, raw(list.map((f) => `${f.emoji} ${f.label}`).join('  ')))] : [])], async () => {
        const text = safeText(r, me, label.value).trim(); if (!text) throw new KitError('required', '이름표를 넣어 주세요.'); if (list.length >= 20) throw new KitError('limit', '이름표는 20개까지예요.');
        await c.setState(r.id, FLAIR, { list: [...list, { id: `f${Date.now().toString(36)}`, label: text, emoji: emoji.value.trim(), self: self.checked }], users });
      });
    }),
    row('자동 관리', '링크와 금지어가 든 글을 막아요', async () => {
      const old = stateOf(r, AUTOMOD), words = field('금지어 (쉼표로 구분)', 600), links = h('input', { type: 'checkbox', 'aria-label': '링크 막기' }); words.value = strings(old.words, 50).join(', '); links.checked = old.blockLinks !== false;
      dialog('자동 관리', [words, h('label', {}, links, '링크 막기')], async () => {
        const rule = { words: words.value.split(',').map((x) => x.trim().slice(0, 20)).filter(Boolean).slice(0, 50), blockLinks: links.checked };
        for (const id of [r.id, ...children]) { const x = c.rooms.get(id); if (x && (id === r.id || kindOf(x)) && power(x, me) >= 50) await c.setState(id, AUTOMOD, rule); }
        toast('저장했어요.');
      });
    }));
  if (power(r, me) >= 100) out.push(row('모임 찾기에 보이기', '모르는 사람도 찾아서 가입을 신청할 수 있어요', async () => { await (await import('./club-find.ts')).openListing(c, r); }));
  if (power(r, me) >= 100) out.push(row('운영진 정하기', '게시판과 회원을 함께 관리해요', async () => {
    const checks = Object.keys(r.members).filter((u) => u !== me && r.members[u]!.membership === 'join' && power(r, u) < 100).map((u) => ({ u, el: h('input', { type: 'checkbox', 'aria-label': nameOf(r, u) }) })); for (const x of checks) x.el.checked = power(r, x.u) >= 50;
    dialog('운영진 정하기', checks.length ? checks.map((x) => h('label', {}, x.el, raw(nameOf(r, x.u)))) : [h('p', {}, '아직 다른 회원이 없어요.')], async () => {
      for (const id of [r.id, ...children]) {
        const room = c.rooms.get(id); if (!room || power(room, me) < 100) continue;
        const p = stateOf(room, 'm.room.power_levels'), users = { ...record(p.users) }; for (const x of checks) if (x.el.checked) users[x.u] = 50; else delete users[x.u];
        await c.setState(id, 'm.room.power_levels', { ...p, users });
      }
    });
  }));
  if (power(r, me) >= 100) out.push(row('공동리더가 할 수 있는 일', '초대, 내보내기, 글 지우기를 나눠 맡겨요', async () => {
    const pl = record(stateOf(r, 'm.room.power_levels')), list = [['invite', '회원 초대와 가입 승인'], ['kick', '회원 내보내기'], ['redact', '다른 사람 글 지우기']].map(([k, label]) => { const el = h('input', { type: 'checkbox', 'aria-label': label! }), n = pl[k!]; el.checked = (typeof n === 'number' ? n : 50) <= 50; return { k: k!, label: label!, el }; });
    const plan = h('input', { type: 'checkbox', 'aria-label': '회원도 일정 만들기' }), boards = children.map((id) => c.rooms.get(id)).filter((x): x is Room => !!x && !!kindOf(x)); plan.checked = boards.some((b) => record(stateOf(b, 'm.room.power_levels').events)[ROOM_EVENT] === 0);
    dialog('공동리더가 할 수 있는 일', [...list.map((x) => h('label', {}, x.el, x.label)), h('label', {}, plan, '회원도 일정 만들기'), h('p', {}, '공동리더는 운영진 정하기에서 골라요. 모임장은 늘 모두 할 수 있어요.')], async () => {
      for (const room of [r, ...boards]) {
        if (power(room, me) < 100) continue; const p = stateOf(room, 'm.room.power_levels');
        await c.setState(room.id, 'm.room.power_levels', { ...p, ...Object.fromEntries(list.flatMap((x) => (x.k === 'kick' ? ['kick', 'ban'] : [x.k]).map((k) => [k, x.el.checked ? 50 : 100]))), ...(room === r ? {} : { events: { ...SHARED.events, ...record(p.events), [ROOM_EVENT]: plan.checked ? 0 : 50 } }) });
      }
      toast('저장했어요.');
    });
  }));
  const banned = Object.keys(r.members).filter((u) => r.members[u]!.membership === 'ban');
  if (power(r, me) >= 50 && banned.length) out.push(row('내보낸 사람', `${banned.length}명은 다시 들어오지 못해요`, async () => {
    const checks = banned.map((u) => ({ u, el: h('input', { type: 'checkbox', 'aria-label': nameOf(r, u) }) }));
    dialog('다시 들어올 수 있게', [...checks.map((x) => h('label', {}, x.el, raw(nameOf(r, x.u)))), h('p', {}, '고른 사람은 다시 초대하거나 링크를 받으면 들어올 수 있어요.')], async () => {
      for (const x of checks) if (x.el.checked) for (const id of [r.id, ...children]) { const room = c.rooms.get(id); if (room?.members[x.u]?.membership === 'ban' && power(room, me) >= 50) await c.unban(id, x.u); }
      toast('풀어 줬어요.');
    });
  }));
  return out;
}

/** 단체방 안 주제(토픽): 주제마다 대화를 따로 모아 본다 */
export function openTopics(c: MatrixClient, r: Room) {
  const list = h('div', { class: 'pc-menu' }), show = () => { const all = topics(events(r)); set(list, ...(all.length ? all.map((t) => { const b = action(t.title, async () => { sheet.close(); openSide(c, r.id, t.id, true); }); b.append(h('small', {}, `글 ${t.count}개`)); return b; }) : [h('p', {}, '주제를 만들면 이야기가 섞이지 않아요.')])); };
  const sheet = openModal(h('div', { class: 'sheet club' }, h('h2', {}, '주제별 대화'), list, action('새 주제 만들기', async () => { const t = field('주제 이름', 40); dialog('새 주제', [t], async () => { const name = safeText(r, c.session.userId, t.value); await c.event(r.id, 'm.room.message', topicStart(name), txnId()); sheet.close(); toast('주제를 만들었어요. 다시 열면 보여요.'); }); })), { label: '주제별 대화' });
  show();
}
