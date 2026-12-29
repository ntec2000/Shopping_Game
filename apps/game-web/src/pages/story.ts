import { seen } from '../stats/seen.ts';
import '../club.css';
import '../lay.css';
import { maskRich } from '../talk/app/safety.ts';
import { h, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { avatar, dataUrl, message, roomHref, talkPage, time, txnId, paint } from '../talk/session.ts';
import { kindOf, stateOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { storyRoom, publicStoryRoom, storyAlias, guestbookRoom, storyPost, feed, STORY } from '../talk/kit/feed.ts';
import { KitError } from '../talk/kit/errors.ts';
import { bodyOf, relOf, type TEvent } from '../talk/kit/event.ts';
import { GUIDES, guideSet } from '../talk/app/community2.ts';
import { ARTICLE, article, boardRule, readingMinutes, claps, CLAP, HIGHLIGHT, SUBSCRIBE, repostNote, repostOf, FOLLOW_TAGS, followTag, taggedFeed, PIN_BOARD, pinTo, type PinBoard } from '../talk/app/blog.ts';
import { closeFriends } from '../talk/people-more.ts';
import { addFriend } from '../talk/kit/contacts.ts';
import { known, openFull } from '../talk/people.ts';
import { blockedOf, friendsOf, saveFriends } from '../talk/friends.ts';
import { pastRing, readSeen, rings, SEEN, slidesOf, type Ring, type Slide } from '../talk/story-ring.ts';
import { feels } from './post-count.ts';
import { openReport } from '../talk/room-tools.ts';
import { guidesOf } from './board.ts';
import { storyGrid } from './story-grid.ts';
import { filesOf } from './post-tools.ts';
import { accountHead, personHead, type HeadHooks } from './story-head.ts';
import { postStats } from '../talk/app/cover.ts';
import { hitWord, OPTS, readOpts, readSaved, readWords, SAVED, toggleSaved, WORDS } from '../talk/app/story-opts.ts';
import { icChat, icFriends, icGear, icList, icSearch, icon } from '../ui/icons.ts';
import { photoUrls, plainRich, readRich, RICH, richBrief, styled } from '../ui/rich.ts';
import { richEditor } from '../ui/rich-editor.ts';
import { upload as uploadVideo } from './shorts.ts';
import { boardCard, commentList, commentsOf, commentsOff, COMMENTS_OFF, feel, nameOf, PAPER, paperPick, photoGrid, postCard, storyPhotos } from './post-card.ts';
import { openComments, originOf } from './post-bar.ts';
import { icMore } from '../talk/menu-ui.ts';
import { inlinePhotos } from './inline-photo.ts';
import { whenPick } from '../ui/when-pick.ts';
import { book } from '../talk/later.ts';
import { clipSlot } from './post-clip.ts';
import { FILES } from '../talk/app/club3.ts';
import { kindState, needOf, record, str, strings, href, link, field, panel, power, action, dialog, writer, confirmAction, events, safeText, friends, inviteButton, roomId, ownerOf } from './club.ts';

const owner = ownerOf;
const story = (r: Room) => kindOf(r) === 'story' || stateOf(r, 'm.room.create')[STORY] === true;
const isPublic = (r: Room) => stateOf(r, 'm.room.join_rules').join_rule === 'public';
/** 그 사람의 전체 공개 스토리. 방 이름이 아니라 종류와 만든 사람으로 찾는다 */
export const publicOf = (c: MatrixClient, user: string) => [...c.rooms.values()].find((r) => !r.encrypted && story(r) && !r.invite && owner(r) === user && isPublic(r));
/** 이미 만든 내 비밀 스토리. 글을 쓸 때 넘겨야 비밀 방이 또 생기지 않는다 */
export const secretOf = (c: MatrixClient) => [...c.rooms.values()].find((r) => !r.encrypted && story(r) && !r.invite && owner(r) === c.session.userId && !isPublic(r));
/** 글 쓰기. 기본은 전체 공개(pub), 비밀을 고르면 초대한 친구만 있는 방(sec)에 쓴다 */
export function compose(c: MatrixClient, r: Room, sec?: Room) {
  if (!isPublic(r)) sec = r; // 비밀 스토리 안에서 쓰면 그대로 비밀
  const scope = h('select', { 'aria-label': '공개 범위', hidden: !isPublic(r) }, h('option', { value: 'all' }, '전체 공개'), h('option', { value: 'secret' }, sec ? '초대한 친구만' : '볼 친구 고르기'));
  // 종류는 고르지 않는다: 제목이 있거나 2,000자가 넘으면 블로그 글, 아니면 스토리
  const title = field('제목 (안 써도 돼요)', 80), pics = inlinePhotos(c, () => body), clip = clipSlot(c), body = richEditor({ label: '오늘의 이야기를 적어 보세요', media: { ...pics.media, video: clip.pick } }), paper = paperPick(body.area);
  title.classList.add('wr-title'); let when: ReturnType<typeof whenPick> | null = null; const later = h('section', { class: 'when-box', hidden: true }, h('h3', {}, '올릴 때'));
  void c.supportsSchedule().then(async (yes) => { if (yes) { when = whenPick(await c.scheduleLimit()); later.append(when.el); later.hidden = false; } }).catch(() => {});
  writer('내 글 쓰기', [title, body.el, clip.el, scope, paper.el, pics.input, later], body.bar, async () => {
    const me = c.session.userId, at = when?.value() ?? 0, text = safeText(r, me, body.text()), head = title.value.trim() ? safeText(r, me, title.value.trim()) : '', first = body.read();
    if (!text && !head && !photoUrls(first).length && !clip.has()) throw new KitError('required', '글이나 사진, 영상을 넣어 주세요');
    const long = !!head || text.length > 2000, name = head || text.split('\n').find((x) => x.trim())?.trim().slice(0, 40) || '', body2 = text || tr(photoUrls(first).length || !clip.has() ? '사진' : '영상');
    if (long) article(boardRule(['free'], [], 0), { kind: 'free', title: name, body: body2 }, 3, 100); // 사진을 올리기 전에 글부터 확인
    const { rich, urls } = await pics.send(r, first), photos = urls.map((url) => ({ url })), clips = await clip.send();
    let content: Record<string, unknown> = long ? { ...article(boardRule(['free'], [], 0), { kind: 'free', title: name, body: body2, photos: urls, membersOnly: true }, 3, 100), [STORY]: { photos } } : storyPost(text || (photos.length ? '' : body2), photos);
    safeText(r, me, str(content.body, 21000)); if (styled(rich)) content = { ...content, [RICH]: maskRich(rich) }; if (paper.value() !== 'plain') content = { ...content, [PAPER]: paper.value() };
    if (clips.length) content = { ...content, [FILES]: clips };
    const post = async (to: string) => { const full = { ...content, [ARTICLE]: { ...record(content[ARTICLE]), membersOnly: true, tags: tagsIn(text) } }; if (at) { await book(c, to, full, at); toast('정한 시각에 올라가요. 메뉴의 예약함에서 볼 수 있어요.'); } else await c.event(to, 'm.room.message', full, txnId()); };
    if (scope.value !== 'secret' && isPublic(r)) await post(r.id); else if (sec) await post(sec.id); else makeSecret(c, post);
  });
}
/** 마이 스토리 맨 위 글 칸: 글만 바로 올린다. 사진과 비밀 글은 아래 단추로 여는 글쓰기에서 */
function quick(cur: () => MatrixClient | null, full: () => void) {
  const text = h('textarea', { class: 'inp', rows: 2, maxlength: 2000, 'aria-label': '스토리 글', placeholder: tr('오늘 있었던 일을 남겨 보세요') }) as HTMLTextAreaElement;
  const go = action('스토리 남기기', async () => {
    const c = cur(), v = text.value.trim(); if (!c) return; if (!v) { toast('내용을 적어 주세요'); text.focus(); return; }
    const me = c.session.userId, had = [...c.rooms.values()].find((r) => !r.encrypted && !r.invite && story(r) && owner(r) === me && isPublic(r)), id = had?.id ?? await makeStory(c), r = had ?? c.rooms.get(id) ?? await c.seen(id);
    if (!r) throw new KitError('required', '잠시 뒤에 다시 눌러 주세요.');
    await c.event(id, 'm.room.message', { ...storyPost(safeText(r, me, v), []), [ARTICLE]: { membersOnly: true, tags: tagsIn(v) } }, txnId()); text.value = ''; toast('스토리를 올렸어요. 까까바톡 회원 누구나 볼 수 있어요.');
  }, '');
  return h('section', { class: 'ly ly-write', 'aria-label': '스토리 쓰기' }, text, go, h('button', { type: 'button', class: 'ly-all', onclick: full }, '사진·영상을 넣거나 비밀 글로 쓰기'));
}
/** 글 속 #꼬리표 */
const icSave = icon('M6 4h12v16l-6-4-6 4z');
const tagsIn = (text: string) => [...new Set([...text.matchAll(/#([\p{L}\p{N}_]{1,16})/gu)].map((x) => x[1]!))].slice(0, 5);
const OPEN = { 'm.reaction': 0, 'm.room.message': 0, 'm.room.redaction': 0 /* 자기 반응을 취소하고 자기 댓글을 지운다. 남의 것은 redact(주인만)가 막는다 */, [CLAP]: 0, [HIGHLIGHT]: 0 };
let levelled = false;
/** 예전에 만든 내 스토리 방도 지금 규칙(댓글, 반응 취소)으로 맞춘다. 주인만 바꿀 수 있어 주인이 앱을 열 때 한 번 한다 */
export function fixLevels(c: MatrixClient) {
  if (levelled) return; levelled = true;
  for (const r of c.rooms.values()) {
    if (r.invite || r.encrypted || !story(r) || owner(r) !== c.session.userId) continue; const now = stateOf(r, 'm.room.power_levels'), had = record(now.events); if (!now.users || Object.keys(OPEN).every((k) => had[k] === 0)) continue;
    void c.setState(r.id, 'm.room.power_levels', { ...now, events: { ...had, ...OPEN } }).catch(() => { levelled = false; });
  }
}
const boardsOf = (c: MatrixClient): PinBoard[] => {
  const v = c.account.get(PIN_BOARD)?.boards;
  return (Array.isArray(v) ? v : []).slice(0, 30).map(record).map((b) => ({ name: str(b.name, 30), secret: true, editors: [], pins: (Array.isArray(b.pins) ? b.pins : []).slice(0, 500).map(record).map((p) => ({ url: str(p.url, 200), from: str(p.from, 900), note: str(p.note, 100) })).filter((p) => p.url) })).filter((b) => b.name);
};

const make = (c: MatrixClient, request: ReturnType<typeof storyRoom>) => c.create({ ...request, initial_state: [...request.initial_state, kindState('story')], power_level_content_override: { ...request.power_level_content_override, events: { ...request.power_level_content_override.events, ...OPEN } } });
/** 전체 공개 스토리를 바로 만든다. 친구를 고를 필요가 없다 */
/** 내 전체 공개 스토리 방을 만들고(있으면 그 방) 번호를 돌려준다 */
export async function makeStory(c: MatrixClient): Promise<string> { const me = c.session.userId; return make(c, publicStoryRoom(me)).catch(async () => (await c.join(storyAlias(me)) as { room_id: string }).room_id); } // 이미 만든 적이 있으면 그 방
export async function startStory(c: MatrixClient) {
  const id = await makeStory(c);
  toast('내 스토리를 만들었어요. 이제 글을 올려 보세요.'); location.hash = href('story', id);
}
/** 비밀 글을 볼 친구를 골라 초대 방을 만들고 첫 글을 올린다. 초대받지 않은 사람은 글이 있는 것도 모른다 */
function makeSecret(c: MatrixClient, post: (roomId: string) => Promise<unknown>) {
  const me = c.session.userId, close = new Set(closeFriends(c)), list = friends(c);
  if (!list.length) { dialog('비밀 글', [h('p', {}, '아직 친구가 없어요. 친구를 추가하면 비밀 글을 볼 친구를 고를 수 있어요.'), link('친구 추가하러 가기', '#/friends')], async () => {}); return; }
  const checks = list.map((user) => ({ user, input: h('input', { type: 'checkbox', 'aria-label': `${user} 초대`, checked: close.has(user) }) }));
  dialog('비밀 글을 볼 친구', [h('p', {}, '고른 친구만 볼 수 있고, 다른 사람에게는 글이 있다는 것도 보이지 않아요.'), h('p', { class: 'muted' }, '비밀 글은 대화처럼 끝에서 끝까지 잠그지는 않아요. 서버 관리자는 볼 수 있으니, 아주 민감한 내용은 1:1 비밀 대화로 보내 주세요.'), ...checks.map((x) => h('label', {}, x.input, raw(friendsOf(c).friends[x.user]?.name || x.user.slice(1).split(':')[0]!)))], async () => {
    const selected = checks.filter((x) => x.input.checked).map((x) => x.user);
    if (!selected.length) throw new KitError('required', '친구를 한 명 이상 골라 주세요.');
    const id = await make(c, { ...storyRoom(me, selected), name: '비밀 스토리' }); await post(id);
    const guestId = await c.create({ ...guestbookRoom(me, selected), initial_state: [kindState('guestbook')] }); await c.setState(id, 'com.kkakkabatalk.guestbook', { roomId: guestId });
  });
}

function storyMenu(c: MatrixClient, r: Room, e: TEvent) {
  const me = c.session.userId, list: HTMLElement[] = [], add = (label: string, fn: () => Promise<unknown>) => list.push(action(label, async () => { menu.close(); await fn(); }));
  const pics = storyPhotos(e), msg = r.msgs.find((m) => m.id === e.event_id);
  const kept = readSaved(c.account.get(SAVED)), had = kept.some((x) => x.e === e.event_id);
  add(had ? '저장한 글에서 빼기' : '저장하기', async () => { await c.setAccount(SAVED, { list: toggleSaved(readSaved(c.account.get(SAVED)), { r: r.id, e: e.event_id }) }); toast(had ? '저장한 글에서 뺐어요.' : '저장했어요. 마이 스토리의 저장한 글에서 볼 수 있어요.'); });
  if (pics.length) add('사진 보드에 담기', async () => {
    const boards = boardsOf(c), name = field('보드 이름', 30); name.value = boards[0]?.name ?? '';
    dialog('사진 보드에 담기', [name, h('p', {}, '나만 보는 사진 모음이에요.')], async () => {
      const n = name.value.trim(); if (!n) throw new KitError('required', '보드 이름을 넣어 주세요.');
      let b = boards.find((x) => x.name === n) ?? { name: n, pins: [], editors: [], secret: true };
      for (const url of pics) if (!b.pins.some((p) => p.url === url)) b = pinTo(b, me, me, url, `${r.id}|${e.event_id}`);
      await c.setAccount(PIN_BOARD, { boards: [b, ...boards.filter((x) => x.name !== n)].slice(0, 30) }); toast('담았어요.');
    });
  });
  if (owner(r) === me) {
    const off = strings(stateOf(r, COMMENTS_OFF).ids, 500); add(off.includes(e.event_id) ? '댓글 다시 받기' : '이 글 댓글 끄기', async () => { await c.setState(r.id, COMMENTS_OFF, { ids: off.includes(e.event_id) ? off.filter((x) => x !== e.event_id) : [...off, e.event_id].slice(-500) }); });
    const on = r.pinned.includes(e.event_id); add(on ? '대표 글에서 빼기' : '대표 글로 고정', async () => { await c.setPinned(r.id, { pinned: on ? [] : [e.event_id] }); });
    add('하이라이트에 넣기', async () => {
      const name = field('하이라이트 이름', 40), guides = guidesOf(stateOf(r, GUIDES)); name.value = guides[0]?.title ?? '';
      dialog('하이라이트에 넣기', [name], async () => { const old = guides.find((g) => g.title === name.value.trim()); await c.setState(r.id, GUIDES, guideSet({ list: guides }, name.value, [...(old?.items ?? []), e.event_id])); });
    });
  }
  if (msg) add('신고', async () => { openReport(c, r, msg); });
  if (e.sender === me) add('고치기', async () => { (await import('./post-edit.ts')).editPost(c, r, e, events(r)); });
  if (e.sender === me) add('삭제', async () => { confirmAction('이 글을 모두에게서 삭제할까요? 되돌릴 수 없어요.', async () => { await (await import('../talk/unsend.ts')).removePost(c, r.id, e.event_id, e.content); }); });
  const menu = openModal(h('div', { class: 'sheet pc-menu' }, ...list), { label: '글 메뉴' });
}

/** 리포스트한 글은 원글의 사진과 영상을 그대로 넘겨 본다. 원글이 지워졌으면 그렇게 알린다 */
function repostSlides(c: MatrixClient, s: Slide): Slide[] {
  const here = c.rooms.get(s.item.roomId), e = here && events(here).find((x) => x.event_id === s.item.id), ref = e && repostOf(e); if (!ref) return [s];
  const o = originOf(c, ref), note = repostNote(s.item.text), text = (t: string) => ({ ...s.item, text: [note, t].filter(Boolean).join('\n\n') });
  if (!o.e || !o.room || blockedOf(c).includes(o.e.sender)) return [{ item: text(tr('리포스트한 글이에요. 아래에서 원래 글을 볼 수 있어요.')) }];
  const from = tr('{0}님의 글을 리포스트했어요').replace('{0}', nameOf(o.room, o.e.sender));
  return slidesOf({ ...s.item, photos: storyPhotos(o.e).map((url) => ({ url })) }, o.e.content).map((x) => ({ ...x, item: text(`${from}\n${bodyOf(o.e!)}`) }));
}
/** 24시간 스토리를 화면 가득 연다 */
function viewStories(c: MatrixClient, rs: Ring[], i: number, write: () => void) {
  const me = c.session.userId, home = (u: string) => c.rooms.get(rs.find((x) => x.owner === u)!.slides[0]!.item.roomId)!;
  rs = rs.map((x) => ({ ...x, slides: x.slides.flatMap((s) => repostSlides(c, s)) }));
  void import('../talk/story-view.ts').then((v) => v.openStories(c, rs, i, { name: (u) => u === me ? tr('내 스토리') : friendsOf(c).friends[u]?.name || nameOf(home(u), u), face: (u) => u === me ? c.me.avatar : home(u).members[u]?.avatar, write, href: (r, id) => href('story', r, id), closed: (r) => !isPublic(c.rooms.get(r)!), done: paint,
    mine: (id, post) => { const r = c.rooms.get(id), f = r && feels(events(r), post, me).mine; return f ? relOf(f).key! : ''; }, react: async (id, post, key) => { const r = c.rooms.get(id)!; await feel(c, r, post, key, feels(events(r), post, me).mine); },
    comments: (id, post, closed) => openComments(c, c.rooms.get(id)!, post, closed) }), (e: unknown) => toast(message(e), 'err'));
}
/** 맨 위 스토리 줄: 내 스토리, 새 글이 있는 친구(연두 테), 다 본 친구(회색 테), 오늘 글이 없는 친구(테 없음, 프로필로) */
function storyRow(c: MatrixClient, open: Room[], write: () => void, here = '') {
  const me = c.session.userId, off = new Set(blockedOf(c)), home = new Map<string, Room>(); for (const r of open) if (!off.has(owner(r)) && !home.has(owner(r))) home.set(owner(r), r);
  const now = Date.now(), all = rings(open.filter((r) => home.has(owner(r))).map((r) => ({ roomId: r.id, owner: owner(r), events: events(r) })), readSeen(c.account.get(SEEN), now), now), own = all.find((x) => x.owner === me), list = all.filter((x) => x.owner !== me);
  for (const [u, r] of home) if (u !== me && !list.some((x) => x.owner === u)) { const p = pastRing({ roomId: r.id, owner: u, events: events(r) }); if (p) list.push(p); } // 오늘 글이 없는 친구는 지난 사진과 영상
  const name = (u: string) => u === me ? tr('내 스토리') : friendsOf(c).friends[u]?.name || nameOf(home.get(u)!, u), face = (u: string) => u === me ? c.me.avatar : home.get(u)?.members[u]?.avatar;
  const one = (r: Ring, i: number) => h('button', { type: 'button', class: r.fresh ? 'is-new' : 'is-seen', 'aria-current': r.owner === here ? 'true' : undefined, 'aria-label': tr(r.fresh ? '{0}, 새 스토리 {1}개' : '{0}, 다 본 스토리').replace('{0}', name(r.owner)).replace('{1}', String(r.fresh)), onclick: () => viewStories(c, list, i, write) }, avatar(name(r.owner), face(r.owner), r.owner), h('span', {}, raw(name(r.owner))));
  return h('nav', { class: 'bd-people', 'aria-label': '친구 스토리' },
    h('button', { type: 'button', class: own ? 'is-seen' : 'is-add', 'aria-label': own ? '내 스토리 보기' : '내 스토리에 올리기', onclick: () => { if (own) viewStories(c, [own], 0, write); else write(); } }, avatar(c.me.name, c.me.avatar, me), own ? null : h('i', { 'aria-hidden': 'true' }, '+'), h('span', {}, '내 스토리')),
    ...list.map(one), ...[...home].filter(([u]) => u !== me && !list.some((x) => x.owner === u)).map(([u, r]) => h('a', { href: href('story', r.id) }, avatar(name(u), face(u), u), h('span', {}, raw(name(u))))));
}

let momentOpen = false;
const tried = new Set<string>();
/** 친구의 전체 공개 스토리에 들어가 피드에 이어 보이게 한다. 한 번 해 본 친구는 이 창을 닫을 때까지 다시 묻지 않는다 */
export async function joinFriends(c: MatrixClient) {
  const have = new Set([...c.rooms.values()].filter((r) => !r.invite && story(r) && isPublic(r)).map(owner));
  for (const f of friends(c).slice(0, 60)) { if (have.has(f) || tried.has(f)) continue; tried.add(f); await c.join(storyAlias(f)).catch(() => {}); }
}
const icGrid = icon('M4 4h16v16H4z', 'M4 9.3h16', 'M4 14.7h16', 'M9.3 4v16', 'M14.7 4v16'), icCards = icon('M5 4h14v7H5z', 'M5 14h14v6H5z'), icRepost = icon('M4 11V9a3 3 0 0 1 3-3h12', 'M16 3l3 3-3 3', 'M20 13v2a3 3 0 0 1-3 3H5', 'M8 21l-3-3 3-3'), icBookmark = icon('M6 4h12v16l-6-4-6 4z'), icHeart = icon('M12 20s-7.500-4.600-7.500-10A4.300 4.300 0 0 1 12 7.300 4.300 4.300 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10z');
const scroller = () => document.querySelector<HTMLElement>('main.main') ?? document.documentElement; // 앱은 창이 아니라 main이 스크롤된다
let feedView: 'all' | 'chon' | 'list' | 'ask' = 'all';
/** 친구 탭의 '1촌 신청 N'에서: 피드를 받은 신청으로 연다 */
export const showChonAsks = () => { feedView = 'ask'; };
const tabOf = new Map<string, 'all' | 'text' | 'gallery' | 'repost' | 'saved' | 'liked' | undefined>(), scrollOf = new Map<string, number>(); // 상세에서 뒤로 오면 보던 탭과 자리 그대로
let shelf: '' | 'pins' | 'saved' = ''; // 내 계정 화면의 '저장한 글', '사진 보드'에서 이어 연다
/** where 'me'는 내 계정 화면: 내 전체 공개 스토리를 찾아 연다 */
export function storyPage(where?: string, eventId?: string) {
  let moment: typeof import('../talk/moment-ui.ts') | undefined, disposed = false, banned = false, joining = false, tag = '', only: { title: string; items: string[] } | undefined, showPins = shelf === 'pins', showSaved = shelf === 'saved', limit = 20, tab = tabOf.get(where ?? ''), restored = !!eventId;
  shelf = '';
  const key = where ?? '', more = new IntersectionObserver((xs) => { if (xs.some((x) => x.isIntersecting)) (xs[0]!.target as HTMLButtonElement).click(); }, { rootMargin: '400px' }); // 끝까지 내리면 저절로 더
  void import('../talk/moment-ui.ts').then((m) => { if (!disposed) { moment = m; paint(); } }).catch(() => {});
  let album: ((c: MatrixClient) => HTMLElement) | undefined; if (!where) void import('./story-album.ts').then((x) => { if (!disposed) { album = x.keepAlbum({ face: true, max: 9 }); paint(); } }).catch(() => {});
  let now: MatrixClient | null = null, start = () => {}; const box = where ? null : quick(() => now, () => start());
  const page = talkPage(where?.startsWith('@') ? '프로필' : '마이 스토리', (c) => {
    const root = h('div', { class: 'club bd' }), me = c.session.userId, rooms = [...c.rooms.values()].filter((r) => !r.encrypted && story(r));
    const own = rooms.filter((r) => !r.invite && owner(r) === me), mine = own.find(isPublic), sec = own.find((r) => !isPublic(r)), who = where?.startsWith('@') ? where : '', id = where === 'me' ? mine?.id : who ? (rooms.find((r) => !r.invite && owner(r) === who && isPublic(r)) ?? rooms.find((r) => !r.invite && owner(r) === who))?.id : where, current = id ? rooms.filter((r) => r.id === id) : rooms;
    const add = () => { if (mine) compose(c, mine, sec); else void startStory(c).catch((e: unknown) => toast(message(e), 'err')); }, lane = (here = '') => storyRow(c, rooms.filter((r) => !r.invite), add, here);
    now = c; start = add;
    if (who && !id) { // 스토리를 아직 안 읽어 온 사람은 들어가 보고, 없으면 같은 모양의 프로필만
      if (!tried.has(who)) { tried.add(who); void c.join(storyAlias(who)).then(() => paint(), () => {}); }
      const p = whoIs(c, who); root.append(lane(who), personHead(c, { user: who, ...p }, otherActs(c, who, p.name, '', undefined))); return [root];
    }
    if ((id || where === 'me') && !eventId) { if (!joining) { joining = true; void joinFriends(c); } root.append(lane(current[0] ? owner(current[0]) : me)); }
    if (where === 'me' && !mine) { root.append(h('section', { class: 'club-panel ac-none' }, avatar(c.me.name, c.me.avatar, me), h('h2', {}, raw(c.me.name)), h('p', {}, '사진과 글을 올리면 여기에 내 화면이 만들어져요.'), action('+ 첫 글 올리기', () => startStory(c), 'btn--primary'), action('프로필 편집', async () => (await import('../talk/profile-home.ts')).editHome(c)))); return [root]; }
    if (id && !current.length) { root.append(h('p', {}, '초대를 받지 않았거나 열 수 없는 스토리예요.'), link('마이 스토리', '#/story')); return [root]; }
    for (const r of current) if (r.invite) root.append(panel(h('b', {}, raw(str(r.members[owner(r)]?.name, 80) || str(r.title, 80))), h('p', {}, '스토리에 초대했어요'), inviteButton(c, r)));
    const open = current.filter((r) => !r.invite), one = id ? open[0] : undefined;
    if (one) { root.append(...profile(c, one)); if (owner(one) !== me) { seen('story', owner(one), 'view'); if (eventId) seen('story', owner(one), 'read', eventId); } }
    else if (!id) {
      if (open.length || friends(c).length) root.append(storyRow(c, open, add));
      if (album) root.append(album(c)); // 내 프로필과 그 아래 내 앨범. 어느 단추를 골라도 늘 이 자리
      if (box && feedView !== 'list' && feedView !== 'ask') root.append(box); // 글 칸은 앨범 아래. 위에 두면 앨범이 첫 화면에서 밀려난다
      if (mine && !banned) { banned = true; void import('../talk/people.ts').then((x) => x.sweepBlocked(c)); }
      if (!joining) { joining = true; void joinFriends(c); }
      if (moment) { const d = h('details', { class: 'bd-moment' }, h('summary', {}, '오늘의 순간'), moment.momentPanel(c)); d.open = momentOpen; d.addEventListener('toggle', () => { momentOpen = d.open; }); root.append(d); }
    }

    const chon = record(c.account.get(SUBSCRIBE)?.blogs);
    const bar = id ? null : h('div', { class: 'pc-pills', role: 'group', 'aria-label': '마이 스토리 보기' }, ...([['all', '모두'], ['chon', '1촌 새 글'], ['list', '1촌 목록'], ['ask', '1촌 신청']] as const).map(([v, t]) => { const b = h('button', { type: 'button', 'aria-pressed': String(feedView === v && (v !== 'all' || !(tag || only || showPins || showSaved))) }, t); b.addEventListener('click', () => { feedView = v; tag = ''; only = undefined; showPins = showSaved = false; paint(); }); return b; })); if (bar) root.append(bar);
    if (!id && feedView === 'list') { root.append(chonList(c, chon)); return [root]; }
    if (!id && feedView === 'ask') { root.append(chonAsks(c, chon)); return [root]; }
    const postsOf = (list: readonly Room[]) => list.flatMap((r) => {
      const evs = events(r).filter((e) => typeof e.content.body !== 'string' || e.content.body.length <= 21000);
      return feed([{ roomId: r.id, owner: owner(r), events: evs }], 500).map((it) => ({ r, evs, it, e: evs.find((e) => e.event_id === it.id)! }));
    }).sort((a, b) => b.it.ts - a.it.ts), all = postsOf(open.filter((r) => id || feedView !== 'chon' || chon[r.id]));
    const follow = strings(c.account.get(FOLLOW_TAGS)?.tags, 30), guides = one ? guidesOf(stateOf(one, GUIDES)) : [], pins = boardsOf(c), kept = readSaved(c.account.get(SAVED)), hide = readWords(c.account.get(WORDS));
    const chip = (label: string, on: boolean, fn: () => void, user = false) => { const b = h('button', { type: 'button', 'aria-pressed': String(on) }, user ? raw(label) : label); b.addEventListener('click', () => { fn(); paint(); }); return b; };
    const chips = [...guides.map((g) => chip(g.title, only?.title === g.title, () => { only = only?.title === g.title ? undefined : g; showPins = false; }, true)),
      ...[...new Set([...follow, ...(tag ? [tag] : [])])].map((t) => chip(`#${t}`, tag === t, () => { tag = tag === t ? '' : t; showPins = false; }, true)),
      ...(!id && pins.length ? [chip('사진 보드', showPins, () => { showPins = !showPins; showSaved = false; tag = ''; })] : []),
      ...(!id && (kept.length || showSaved) ? [chip('저장한 글', showSaved, () => { showSaved = !showSaved; showPins = false; tag = ''; })] : [])];
    if (bar) bar.append(...chips); else if (chips.length) root.append(h('div', { class: 'pc-pills' }, chip('모두', !tag && !only && !showPins && !showSaved, () => { tag = ''; only = undefined; showPins = showSaved = false; }), ...chips));
    if (tag) root.append(action(follow.includes(tag) ? '이 꼬리표 그만 따라가기' : '이 꼬리표 따라가기', async () => { await c.setAccount(FOLLOW_TAGS, { tags: followTag(follow, tag) }); }));
    if (showPins) {
      if (!pins.length) root.append(h('p', { class: 'bd-empty' }, '사진 보드가 없어요. 글의 더 보기에서 사진을 담아 보세요.'));
      for (const b of pins) root.append(h('h3', {}, raw(`${b.name} ${b.pins.length}`)), h('div', { class: 'bd-photos' }, ...b.pins.map((p) => photoGrid(c, [p.url], p.from ? href('story', p.from.split('|')[0]!) : undefined)).filter((x) => !!x)), action('보드 지우기', async () => confirmAction('이 사진 보드를 지울까요? 원래 글은 그대로 있어요.', async () => { await c.setAccount(PIN_BOARD, { boards: boardsOf(c).filter((x) => x.name !== b.name) }); })));
      return [root];
    }
    const tagged = tag ? new Set(taggedFeed(all.map((x) => x.e), [tag]).map((e) => e.event_id)) : null, shown = all.filter((x) => (!tagged || tagged.has(x.it.id)) && (!only || only.items.includes(x.it.id)) && (!showSaved || id || kept.some((k) => k.e === x.it.id)));
    if (one) shown.sort((a, b) => Number(b.r.pinned.includes(b.it.id)) - Number(a.r.pinned.includes(a.it.id)));
    if (one && !tag && !only) {
      const pick = (t: typeof tab) => () => { tab = t; tabOf.set(key, t); limit = 20; };
      tab ??= shown.some((x) => x.it.photos.length || filesOf(x.e).some((f) => f.type.startsWith('video/'))) ? 'gallery' : 'all'; // 사진이 있으면 세 칸 격자부터
      const photosOf = (c2: MatrixClient, own0: readonly { url: string }[], e: TEvent) => { const ref = repostOf(e), o = ref && originOf(c2, ref); return o?.e ? storyPhotos(o.e) : own0.map((p) => p.url); }; // 리포스트는 원글의 사진으로
      const face = (label: string, ic: () => SVGElement, t: typeof tab) => h('button', { type: 'button', 'aria-pressed': String(tab === t), 'aria-label': label, onclick: () => { pick(t)(); paint(); } }, ic());
      if (!eventId) root.append(h('div', { class: 'ac-tabs', role: 'group', 'aria-label': '스토리 보기' }, face('사진과 영상', icGrid, 'gallery'), face('모든 글', icCards, 'all'), face('글만', icList, 'text'), face('리포스트', icRepost, 'repost'), ...(owner(one) === me ? [face('저장한 글', icBookmark, 'saved'), face('좋아요한 글', icHeart, 'liked')] : [])));
      if (!eventId && (tab === 'repost' || (owner(one) === me && (tab === 'saved' || tab === 'liked')))) { // 리포스트는 이 사람의 것, 저장과 좋아요는 내가 볼 수 있는 모든 스토리에서
        const off = new Set(blockedOf(c)), list = tab === 'repost' ? shown.filter((x) => repostOf(x.e)) : postsOf(rooms.filter((r) => !r.invite && !off.has(owner(r)))).filter((x) => tab === 'saved' ? kept.some((k) => k.e === x.it.id) : !!feels(x.evs, x.it.id, me).mine);
        root.append(list.length ? storyGrid(c, list.slice(0, 120).map((x) => ({ id: x.it.id, photos: photosOf(c, x.it.photos, x.e), e: x.e, pinned: false })), (pid) => { const x = list.find((y) => y.it.id === pid); if (x) location.hash = href('story', x.r.id, pid); }, true) : h('p', { class: 'bd-empty' }, tab === 'repost' ? '아직 리포스트한 글이 없어요.' : tab === 'saved' ? '아직 저장한 글이 없어요.' : '아직 좋아요를 누른 글이 없어요.'));
        return [root];
      }
      if (tab === 'gallery' && !eventId) {
        root.append(storyGrid(c, shown.map((x) => ({ id: x.it.id, photos: photosOf(c, x.it.photos, x.e), e: x.e, pinned: x.r.pinned.includes(x.it.id) })), (pid) => { location.hash = href('story', one.id, pid); }));
        if (one.prev) root.append(action('지난 글 더 불러오기', async () => { await c.older(one); }));
        return [root];
      }
    }
    const cardOf = ({ r, evs, it, e }: typeof shown[number], whole: boolean) => {
      const full = whole && (!!eventId || (!str(record(e.content[ARTICLE]).title, 100) && it.text.length <= 500)); // 모아 보기에서 제목 있는 글·긴 글은 줄여 보이고 눌러서 읽는다
      const a = record(e.content[ARTICLE]), title = str(a.title, 100), text = title && it.text.startsWith(title) ? it.text.slice(title.length).trim() : it.text, ref = repostOf(e), kept0 = readSaved(c.account.get(SAVED)).some((x) => x.e === it.id), plain = !readRich(e.content[RICH]).length, canReply = power(r, me) >= needOf(r);
      const card = postCard(c, r, e, evs, { ...(!full ? { href: href('story', r.id, it.id) } : {}), title, text: ref ? repostNote(it.text) : text, ...(ref ? { origin: ref } : {}), caption: !title && !ref && plain && it.photos.length > 0 && text.length <= 500, photos: it.photos.map((p) => p.url), tags: strings(a.tags, 5), onTag: (t) => { tag = t; only = undefined; paint(); }, pinned: !!one && r.pinned.includes(it.id), comment: canReply, more: [
        h('button', { type: 'button', class: 'pc-act is-save', 'aria-pressed': String(kept0), 'aria-label': kept0 ? '저장한 글에서 빼기' : '저장하기', onclick: () => { void c.setAccount(SAVED, { list: toggleSaved(readSaved(c.account.get(SAVED)), { r: r.id, e: it.id }) }).then(() => toast(kept0 ? '저장한 글에서 뺐어요.' : '저장했어요. 마이 스토리의 저장한 글에서 볼 수 있어요.'), (x: unknown) => toast(message(x), 'err')); } }, icSave()),
        h('button', { type: 'button', class: 'pc-act', 'aria-label': '더 보기', onclick: () => storyMenu(c, r, e) }, icMore()),
      ] });
      if (!isPublic(r)) card.prepend(h('small', { class: 'bd-secret' }, '비밀 글 · 초대한 친구만'));
      if (title) card.append(h('small', { class: 'bd-read' }, `읽는 시간 약 ${readingMinutes(it.text)}분`));
      const replies = commentsOf(evs, it.id).filter((x) => x.sender === me || !hide.length || !hitWord(hide, bodyOf(x))), list = full ? replies : replies.slice(-2);
      if (list.length) card.append(commentList(c, r, evs, it.id, list, owner(r)));
      if (full && commentsOff(r, it.id)) card.append(h('p', { class: 'muted' }, '이 글은 댓글을 받지 않아요.'));
      if (list.length < replies.length) card.append(link(`댓글 ${replies.length}개 모두 보기`, href('story', r.id, it.id)));
      return card;
    };
    if (one && eventId) { // 글 하나: 본문 전체·댓글 모두, 아래에 이전·다음 글
      const at = shown.findIndex((x) => x.it.id === eventId), x = shown[at];
      root.append(link('← 글 목록', href('story', one.id)));
      if (!x) { root.append(h('p', { class: 'bd-empty' }, '지워졌거나 아직 불러오지 않은 글이에요.')); if (one.prev) root.append(action('지난 글 더 불러오기', async () => { await c.older(one); })); return [root]; }
      const step = (y: typeof x | undefined, label: string) => y ? h('a', { class: 'bl-step', href: href('story', one.id, y.it.id) }, h('small', {}, label), h('b', {}, raw(str(record(y.e.content[ARTICLE]).title, 100) || y.it.text.slice(0, 60) || tr('사진')))) : h('span', {});
      root.append(cardOf(x, true), h('nav', { class: 'bl-steps', 'aria-label': '이전 글과 다음 글' }, step(shown[at + 1], '이전 글'), step(shown[at - 1], '다음 글')));
      return [root];
    }
    const list = one && tab === 'text' ? shown.filter((x) => str(record(x.e.content[ARTICLE]).title, 100) || x.it.text.length >= 20) : shown;
    root.append(h('div', { class: one && tab === 'text' ? 'bl-list' : 'pc-list' }, ...list.slice(0, limit).map((x) => one && tab === 'text' ? blogItem(c, x.r, x.e, x.evs, x.it) : cardOf(x, !one))));
    if (showSaved && !id && kept.length > list.length) root.append(h('p', { class: 'muted' }, '지워졌거나 아직 불러오지 않은 글은 보이지 않아요.'));
    if (!list.length && open.length) root.append(h('p', { class: 'bd-empty' }, tag || only || showSaved ? '여기에 맞는 글이 없어요.' : '아직 글이 없어요.'));
    if (list.length > limit) { const b = action('더 보기', async () => { limit += 20; paint(); }); more.disconnect(); more.observe(b); root.append(b); }
    else { const old = open.filter((r) => r.prev); if (old.length) root.append(action('지난 글 더 불러오기', async () => { await Promise.all(old.map((r) => c.older(r))); })); }
    // 방명록만 초대가 남아 있어도 수락할 수 있어야 한다.
    for (const r of c.rooms.values()) if (r.invite && !r.encrypted && kindOf(r) === 'guestbook') root.append(panel(h('p', {}, '흔적 남기기 초대'), inviteButton(c, r)));
    if (!restored && list.length) { restored = true; const y = scrollOf.get(key); if (y) for (const ms of [0, 150, 400]) setTimeout(() => { if (!disposed && scroller().scrollTop < 8) scroller().scrollTop = y; }, ms); } // 화면이 붙고 맨 위로 돌린 뒤에 맞춘다
    return [root];
  });
  const off = new AbortController(); if (!eventId) addEventListener('click', () => { scrollOf.set(key, scroller().scrollTop); }, { capture: true, signal: off.signal }); // 화면을 옮기기 직전 자리(옮긴 뒤엔 맨 위로 바뀐다)
  const timer = setInterval(() => { if (!document.hidden) paint(); }, 30000);
  return { ...page, dispose: () => { disposed = true; clearInterval(timer); more.disconnect(); off.abort(); page.dispose?.(); } };
}

/** 1촌 신청 보내기: 짧은 메시지는 건너뛰어도 된다 */
export function askSheet(c: MatrixClient, peer: string, name: string) {
  const msg = h('textarea', { class: 'inp', maxlength: 100, rows: 3, 'aria-label': '함께 보낼 메시지 (선택)', placeholder: '안녕하세요, 1촌 맺고 소식 나눠요. (100자까지, 선택)' }) as HTMLTextAreaElement;
  dialog(tr('{0}님께 1촌 신청').replace('{0}', () => name), [h('p', { class: 'muted' }, '받는 분이 수락하면 서로의 새 글을 1촌 새 글에서 모아 봐요.'), msg], async () => {
    const { ask } = await import('../talk/chon.ts'); await ask(c, peer, msg.value); toast('1촌 신청을 보냈어요. 수락하면 알려 드려요.');
  });
}
/** 수락할 때 그룹 고르기: 있는 그룹을 누르거나 새 이름을 적는다(나만 봐요) */
function pickGroup(c: MatrixClient, done: (g: string) => Promise<void>) {
  const groups = [...new Set(Object.values(record(c.account.get(SUBSCRIBE)?.blogs)).map((v) => str(record(v).group, 20)).filter(Boolean))], f = field('새 그룹 이름 (예: 가족, 회사)', 20);
  const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '어느 그룹에 넣을까요?'), h('p', { class: 'muted' }, '그룹은 나만 봐요. 나중에 1촌 목록에서 바꿀 수 있어요.'),
    groups.length ? h('div', { class: 'pc-pills' }, ...groups.map((g) => h('button', { type: 'button', onclick: async () => { m.close(); await done(g); } }, raw(g)))) : null,
    f, h('div', { class: 'sh-top' }, action('그룹 없이 수락', async () => { m.close(); await done(''); }), action('이 그룹으로 수락', async () => { m.close(); await done(f.value.trim().slice(0, 20)); }, ''))), { label: '그룹 고르기' });
}
/** 1촌 신청: 받은·보낸 신청, 여러 명 한꺼번에 수락·거절, 신청받기 켜고 끄기, 방명록 */
let askTab: 'in' | 'out' = 'in';
function chonAsks(c: MatrixClient, chon: Record<string, unknown>) {
  const box = h('div', { class: 'ca' }), picked = new Set<string>();
  void import('../talk/chon.ts').then((K) => {
    const draw = () => {
      const list = askTab === 'in' ? K.received(c) : K.sent(c), open = K.chonOpen(c);
      const toggle = h('input', { type: 'checkbox', role: 'switch', class: 'k-switch', checked: open, onchange: async () => { try { await K.setChonOpen(c, toggle.checked); toast(toggle.checked ? '1촌 신청을 받아요.' : '새 1촌 신청을 받지 않아요. 지금 1촌은 그대로예요.'); } catch (e) { toggle.checked = !toggle.checked; toast(e instanceof Error ? e.message : String(e), 'err'); } } }) as HTMLInputElement;
      const tab = (v: typeof askTab, t: string, n: number) => h('button', { type: 'button', 'aria-pressed': String(askTab === v), onclick: () => { askTab = v; picked.clear(); draw(); } }, `${tr(t)} ${n}`);
      const many = async (yes: boolean) => { const ids = [...picked]; if (!ids.length) return toast('먼저 신청을 골라 주세요.', 'err'); const go = async (g: string) => { for (const rid of ids) await (yes ? K.accept(c, rid, g) : K.decline(c, rid)); picked.clear(); toast(yes ? tr('{0}명과 1촌이 되었어요.').replace('{0}', String(ids.length)) : '거절했어요.'); draw(); }; if (yes) pickGroup(c, go); else await go(''); };
      const row = (x: { rid: string; who: string; name: string; avatar?: string; msg: string; ts: number }) => {
        const pick = h('input', { type: 'checkbox', 'aria-label': tr('{0} 고르기').replace('{0}', x.name), checked: picked.has(x.rid), onchange: () => { if (pick.checked) picked.add(x.rid); else picked.delete(x.rid); } }) as HTMLInputElement;
        return h('li', { class: 'ca-row' }, askTab === 'in' ? pick : null, avatar(x.name, x.avatar, x.who), h('span', {}, h('b', {}, raw(x.name)), x.msg ? h('p', {}, raw(x.msg)) : null, h('small', {}, time(x.ts))),
          askTab === 'in' ? h('span', { class: 'ca-acts' }, action('수락', async () => pickGroup(c, async (g) => { await K.accept(c, x.rid, g); toast(tr('{0}님과 1촌이 되었어요.').replace('{0}', () => x.name)); draw(); }), ''), action('거절', async () => { await K.decline(c, x.rid); draw(); }),
            action('신고·차단', async () => confirmAction('이 신청을 신고하고 차단할까요? 운영자에게 신고가 가고, 앞으로 이 사람의 신청과 메시지를 받지 않아요.', async () => { await K.report(c, x.rid, x.msg); const { blockPerson } = await import('../talk/people.ts'); await K.decline(c, x.rid).catch(() => {}); await blockPerson(c, x.who); toast('신고하고 차단했어요.'); draw(); })))
            : h('span', { class: 'ca-acts' }, action('신청 취소', async () => { await c.leave(x.rid); draw(); })));
      };
      const me = c.session.userId, guest = [...c.rooms.values()].find((r) => !r.invite && story(r) && owner(r) === me && isPublic(r)), guestId = guest ? str(stateOf(guest, 'com.kkakkabatalk.guestbook').roomId, 401) : '';
      set(box, h('label', { class: 'ca-set' }, h('span', {}, h('b', {}, '1촌 신청받기'), h('small', {}, '끄면 새 신청만 막아요. 지금 1촌은 그대로예요.')), toggle),
        h('div', { class: 'pc-pills', role: 'tablist' }, tab('in', '받은 신청', K.received(c).length), tab('out', '보낸 신청', K.sent(c).length)),
        askTab === 'in' && list.length > 1 ? h('div', { class: 'sh-top' }, action('고른 신청 수락', async () => many(true), ''), action('고른 신청 거절', async () => many(false))) : null,
        list.length ? h('ul', { class: 'ca-list' }, ...list.map(row)) : h('p', { class: 'bd-empty' }, askTab === 'in' ? '받은 1촌 신청이 없어요.' : '보낸 1촌 신청이 없어요.'),
        h('div', { class: 'sh-top' }, roomId(guestId) ? link('내 방명록', href('board', guestId)) : guest ? link('방명록 열기', href('story', guest.id)) : null, link(tr('1촌 목록 {0}명').replace('{0}', String(Object.keys(chon).length)), '#/story')));
    };
    draw();
  });
  return box;
}
/** 1촌 목록: 내 1촌과 나를 보는 회원 두 칸, 찾기, 인원·새 그룹·정렬, 줄마다 사진·이름·설명·사이 단추·⋮ */
let chonFind = '', chonGroup = '', chonSort: 'add' | 'new' | 'name' = 'add', chonSide: 'mine' | 'seen' = 'mine';
const CHON_PPL = 'com.kkakkabatalk.chon_people';
interface ChonRow { key: string; rid: string; user: string; name: string; face?: string; group: string; last: number }
function chonList(c: MatrixClient, chon: Record<string, unknown>) {
  const me = c.session.userId, ppl = record(c.account.get(CHON_PPL)?.people), myStory = [...c.rooms.values()].find((r) => !r.invite && story(r) && owner(r) === me && isPublic(r));
  const seers = new Map(Object.entries(myStory?.members ?? {}).filter(([u, m]) => u !== me && m.membership === 'join'));
  // 공개 스토리가 없는 1촌은 사람으로(프로필·대화). 나중에 더한 사람이 위로
  const mine: ChonRow[] = [...Object.keys(chon).filter(roomId).map((rid) => { const r = c.rooms.get(rid), o = r ? owner(r) : ''; return { key: rid, rid, user: o, name: r ? nameOf(r, o) : tr('들어가지 않은 스토리'), face: r?.members[o]?.avatar, group: str(record(chon[rid]).group, 20), last: r ? events(r).filter((e) => e.type === 'm.room.message' && !e.redacted).at(-1)?.origin_server_ts ?? 0 : 0 }; }),
    ...Object.entries(ppl).map(([id, v]) => ({ key: id, rid: '', user: id, ...whoIs(c, id), group: str(record(v).group, 20), last: 0 }))].reverse();
  const near = new Set(mine.map((x) => x.user)), seen: ChonRow[] = [...seers].map(([u, m]) => ({ key: u, rid: '', user: u, name: friendsOf(c).friends[u]?.name || m.name || u.slice(1).split(':')[0]!, face: m.avatar, group: '', last: 0 })).reverse();
  /** 고른 1촌의 그룹을 한꺼번에 바꾼다. 없애려면 null */
  const put = async (keys: readonly string[], group: string | null) => {
    const blogs = { ...record(c.account.get(SUBSCRIBE)?.blogs) }, people = { ...record(c.account.get(CHON_PPL)?.people) }; let b = false, p = false;
    for (const k of keys) { const at = k in blogs ? blogs : people; if (at === blogs) b = true; else p = true; if (group === null) delete at[k]; else at[k] = { ...record(at[k]), group }; }
    if (b) await c.setAccount(SUBSCRIBE, { blogs }); if (p) await c.setAccount(CHON_PPL, { people });
  };
  const groups = [...new Set(mine.map((x) => x.group).filter(Boolean))]; if (!groups.includes(chonGroup)) chonGroup = '';
  const newGroup = () => {
    if (!mine.length) return toast('1촌이 생기면 그룹을 만들 수 있어요.'); const f = field('그룹 이름 (예: 가족, 회사)', 20), checks = mine.map((x) => ({ x, el: h('input', { type: 'checkbox' }) }));
    dialog('새 그룹', [f, h('p', { class: 'muted' }, '이 그룹에 넣을 1촌을 골라 주세요.'), ...checks.map(({ x, el }) => h('label', {}, el, raw(x.name)))], async () => {
      const name = f.value.trim(), keys = checks.filter((y) => y.el.checked).map((y) => y.x.key); if (!name) throw new KitError('required', '이름을 적어 주세요.'); if (!keys.length) throw new KitError('required', '1촌을 한 명 이상 골라 주세요.'); await put(keys, name); chonGroup = name;
    }, '만들기');
  };
  const rename = () => { const f = field('새 그룹 이름', 20), from = chonGroup; f.value = from; dialog('그룹 이름 바꾸기', [f], async () => { const to = f.value.trim(); if (!to) throw new KitError('required', '이름을 적어 주세요.'); await put(mine.filter((x) => x.group === from).map((x) => x.key), to); chonGroup = to; }); };
  const menu = (x: ChonRow) => {
    const go = (label: string, fn: () => Promise<unknown>) => action(label, async () => { m.close(); await fn(); });
    const m = openModal(h('div', { class: 'sheet pc-menu' }, x.user ? go('프로필 보기', async () => { location.hash = href('story', x.rid || x.user); }) : null, x.user ? go('1:1 채팅', async () => { location.hash = roomHref(await c.openDm(x.user)); }) : null,
      ...(chonSide === 'mine' ? [go('그룹 옮기기', async () => { const f = field('그룹 이름 (예: 가족, 회사)', 20); f.value = x.group; dialog('그룹 옮기기', [f], async () => put([x.key], f.value.trim())); }), go('1촌 끊기', async () => confirmAction('1촌을 끊을까요?', async () => put([x.key], null)))]
        : [go('내 스토리에서 내보내기', async () => confirmAction('이 회원을 내 스토리에서 내보낼까요? 전체 공개라서 다시 들어올 수는 있어요.', async () => c.call('POST', `/rooms/${encodeURIComponent(myStory!.id)}/kick`, { user_id: x.user })))])), { label: '1촌 메뉴' });
  };
  const find = h('input', { type: 'search', value: chonFind, placeholder: '이름이나 그룹을 찾아보세요', 'aria-label': '1촌 찾기' }), side = h('div', { class: 'ch-seg', role: 'tablist', 'aria-label': '1촌 목록' }), body = h('div', { role: 'tabpanel' });
  const sort = h('select', { 'aria-label': '순서' }, h('option', { value: 'add' }, '추가한 순'), h('option', { value: 'new' }, '새 글 순'), h('option', { value: 'name' }, '이름 순')); sort.value = chonSort;
  const count = h('b', { class: 'num', 'aria-live': 'polite' }), grow = h('button', { type: 'button', class: 'ch-new', onclick: newGroup }, '새 그룹');
  const draw = () => {
    const t = chonFind.trim().toLowerCase(), all = chonSide === 'mine' ? mine : seen, list = all.filter((x) => (!t || `${x.name} ${x.group}`.toLowerCase().includes(t)) && (chonSide === 'seen' || !chonGroup || x.group === chonGroup));
    if (chonSort === 'name') list.sort((a, b) => a.name.localeCompare(b.name)); else if (chonSort === 'new') list.sort((a, b) => b.last - a.last);
    set(side, ...([['mine', '내 1촌'], ['seen', '나를 보는 회원']] as const).map(([v, label]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(chonSide === v), onclick: () => { chonSide = v; draw(); } }, label)));
    count.textContent = tr('{0}명').replace('{0}', String(list.length)); grow.hidden = chonSide === 'seen';
    const pills = chonSide === 'mine' && groups.length ? h('div', { class: 'pc-pills' }, ...['', ...groups].map((g) => h('button', { type: 'button', 'aria-pressed': String(chonGroup === g), onclick: () => { chonGroup = g; draw(); } }, g ? raw(g) : '모든 그룹')), chonGroup ? h('button', { type: 'button', onclick: rename }, '이름 바꾸기') : null) : null;
    const row = (x: ChonRow) => {
      const is = near.has(x.user), about = chonSide === 'seen' ? tr(is ? '서로 소식을 보고 있어요' : '내 스토리를 보고 있어요') : [x.group, x.last ? tr(`새 글 ${time(x.last)}`) : tr(x.rid ? '아직 글 없음' : '스토리 없음')].filter(Boolean).join(' · ');
      return h('li', {}, h('a', { href: href('story', x.rid || x.user) }, avatar(x.name, x.face, x.user), h('span', {}, h('b', {}, raw(x.name)), h('small', {}, raw(about)))),
        chonSide === 'seen' && !is ? action('1촌 신청', async () => askSheet(c, x.user, x.name), 'btn--primary btn--sm') : h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => menu(x) }, seers.has(x.user) ? '서로 1촌' : '1촌'),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': tr('{0} 메뉴').replace('{0}', () => x.name), onclick: () => menu(x) }, '⋮'));
    };
    set(body, pills, list.length ? h('ul', { class: 'ch-list' }, ...list.map(row)) : h('p', { class: 'bd-empty' }, all.length ? '맞는 회원이 없어요.' : chonSide === 'mine' ? '아직 1촌이 없어요. 친구 스토리에서 1촌 신청을 눌러 보세요.' : '아직 내 스토리를 보는 회원이 없어요.'));
  };
  find.addEventListener('input', () => { chonFind = find.value; draw(); }); sort.addEventListener('change', () => { chonSort = sort.value as typeof chonSort; draw(); });
  draw(); return h('div', { class: 'ch' }, side, h('div', { class: 'ch-find' }, icSearch(), find), h('div', { class: 'ch-bar' }, count, grow, sort), body);
}
/** 블로그 목록 한 줄: 날짜 → 둥근 대표 사진 → 제목 두 줄 → 회색 내용 두 줄 → 좋아요·댓글 */
function blogItem(c: MatrixClient, r: Room, e: TEvent, evs: readonly TEvent[], it: { id: string; text: string; ts: number; photos: readonly { url: string }[] }) {
  const title = str(record(e.content[ARTICLE]).title, 100), body = title && it.text.startsWith(title) ? it.text.slice(title.length).trim() : it.text, img = h('img', { alt: '', loading: 'lazy' });
  if (it.photos[0]) void c.image(it.photos[0].url).then(dataUrl).then((s) => { img.src = s; }, () => {});
  return h('a', { class: 'bl-item', href: href('story', r.id, it.id) }, h('small', { class: 'bl-date' }, time(it.ts)), it.photos[0] ? h('span', { class: 'bl-cover' }, img) : null,
    h('h3', {}, raw(title || body.slice(0, 60))), title ? h('p', {}, raw(body.slice(0, 300))) : null, h('small', { class: 'bl-count' }, owner(r) !== c.session.userId && readOpts(stateOf(r, OPTS)).hideLikes ? `댓글 ${commentsOf(evs, it.id).length}` : `♥ ${claps(evs, it.id).total} · 댓글 ${commentsOf(evs, it.id).length}`));
}
/** '최근 흔적' 한 줄: 제목과 글을 꾸민 모양 그대로 */
const traceWords = (e: TEvent): Node[] => { const rich = maskRich(readRich(e.content[RICH])), title = boardCard(e).title; return rich.length ? [...(title ? [raw(`${title} `)] : []), ...richBrief(rich, true)] : [raw(bodyOf(e).replace(/\s+/g, ' ').slice(0, 60))]; };
/** 방명록으로 간다. 친구가 아니어도 주인이 '회원 누구나'로 열어 두었으면 들어가서 남긴다. 새 앱을 아직 열지 않아 방명록이 없는 회원에게는 흔적을 1:1 채팅으로 전한다 */
async function leaveTrace(c: MatrixClient, user: string, name: string, guestId: string) {
  if (!roomId(guestId)) {
    const ed = richEditor({ label: '반가운 인사를 남겨 보세요', media: {} });
    writer('흔적 남기기', [ed.el, h('p', { class: 'muted' }, tr('{0}님의 방명록은 다음에 앱을 열 때 만들어져요. 이번 흔적은 1:1 채팅으로 전해 드려요.').replace('{0}', () => name))], ed.bar, async () => {
      const t = ed.text(), rich = ed.read(); if (!t) throw new KitError('required', '내용을 넣어 주세요');
      await c.event(await c.openDm(user), 'm.room.message', { msgtype: 'm.text', body: `${tr('방명록에 남긴 흔적')}\n${t}`, ...(styled(rich) ? { [RICH]: [...plainRich(tr('방명록에 남긴 흔적')), ...rich] } : {}) }, txnId()); toast('흔적을 전했어요.');
    }, '남기기'); return;
  }
  const g = c.rooms.get(guestId);
  if (!g || g.invite || g.members[c.session.userId]?.membership !== 'join') { try { await c.join(guestId); } catch { throw new KitError('ownerOnly', '주인이 초대한 사람만 방명록을 남길 수 있어요.'); } }
  location.hash = href('board', guestId);
}
let opening = false;
async function openGuestbook(c: MatrixClient, r: Room) {
  const ask = guestbookRoom(c.session.userId, []), id = await c.create({ ...ask, initial_state: [...ask.initial_state, kindState('guestbook')] }); await c.setState(r.id, 'com.kkakkabatalk.guestbook', { roomId: id });
}
/** 앱을 열면 한 번: 내 프로필과 방명록이 없으면 만들어 회원 누구나 흔적을 남길 수 있게 한다. 끄거나 초대한 친구만으로 바꾸는 것은 '흔적 받기 설정'에서 */
export async function openMine(c: MatrixClient) {
  if (opening || c.account.get('com.kkakkabatalk.consent')?.done !== true) return; opening = true; // 약관에 동의하기 전에는 만들지 않는다
  try {
    let r = [...c.rooms.values()].find((x) => !x.invite && !x.encrypted && story(x) && owner(x) === c.session.userId && isPublic(x));
    if (!r) { const id = await makeStory(c); r = c.rooms.get(id) ?? await c.seen(id); }
    if (r && !roomId(str(stateOf(r, 'com.kkakkabatalk.guestbook').roomId, 401))) await openGuestbook(c, r);
  } finally { opening = false; }
}
/** 아는 이름과 사진: 친구에 적은 이름, 같은 방에서 본 것, 사진을 누른 자리에서 알던 것 */
function whoIs(c: MatrixClient, id: string): { name: string; face?: string } {
  const m = [...c.rooms.values()].map((r) => r.members[id]).find((x) => x?.name), k = known.get(id);
  return { name: friendsOf(c).friends[id]?.name || k?.name || m?.name || id.slice(1).split(':')[0]!, face: k?.face ?? m?.avatar };
}
/** 남의 화면 단추 넷 */
function otherActs(c: MatrixClient, user: string, name: string, guestId: string, chon: HTMLElement | undefined): HTMLElement[] {
  const near = !!record(c.account.get('com.kkakkabatalk.chon_people')?.people)[user];
  return [chon ?? (near ? h('a', { class: 'btn btn--ghost', href: '#/story', onclick: () => { feedView = 'list'; } }, '✓ 1촌') : action('1촌 신청', async () => askSheet(c, user, name), 'btn--primary')), action('방명록 남기기', () => leaveTrace(c, user, name, guestId)),
    action('1:1 채팅', async () => { location.hash = roomHref(await c.openDm(user)); }), action('콕 찌르기', async () => { await (await import('../talk/nudge.ts')).nudge(c, user, name); }),
    friendsOf(c).friends[user] ? action('꾸민 프로필', async () => openFull(c, user, name, whoIs(c, user).face)) : action('친구 추가', async () => { await saveFriends(c, addFriend(friendsOf(c), user, Date.now())); toast('친구로 추가했어요'); })];
}
/** 한 사람의 스토리 위쪽: 표지, 함께 보는 친구, 방명록·구독·초대 */
function profile(c: MatrixClient, r: Room): HTMLElement[] {
  const me = c.session.userId, user = owner(r), own = user === me, name = nameOf(r, user), guestId = str(stateOf(r, 'com.kkakkabatalk.guestbook').roomId, 401);
  const on = !!record(c.account.get(SUBSCRIBE)?.blogs)[r.id], readers = Object.values(r.members).filter((m) => m.membership === 'join').length - 1, extra: HTMLElement[] = [], more: HeadHooks['more'][number][] = [];
  const secret = () => [...c.rooms.values()].find((x) => !x.invite && story(x) && owner(x) === me && !isPublic(x));
  const trace = () => leaveTrace(c, user, name, guestId);
  if (!own) {
    extra.push(...otherActs(c, user, name, guestId, on ? action('✓ 1촌', async () => confirmAction('1촌을 끊을까요? 이 스토리의 새 글을 모아 보지 않게 돼요.', async () => { const blogs = { ...record(c.account.get(SUBSCRIBE)?.blogs) }; delete blogs[r.id]; await c.setAccount(SUBSCRIBE, { blogs }); })) : action('1촌 신청', async () => askSheet(c, user, name), 'btn--primary')));
  } else {
    if (!roomId(guestId) && isPublic(r)) void openMine(c).catch(() => {});
    if (roomId(guestId)) more.push(['받은 흔적 보기', trace, icChat]);
    else more.push(['흔적 남기기 열기', async () => {
      await openGuestbook(c, r); toast('바꿨어요.');
    }, icChat]);
    more.push(['친구 초대', () => {
      const checks = friends(c).filter((u) => r.members[u]?.membership !== 'join').map((u) => ({ user: u, input: h('input', { type: 'checkbox', 'aria-label': `${u} 초대` }) }));
      dialog('친구 초대', checks.length ? checks.map((x) => h('label', {}, x.input, raw(x.user))) : [h('p', {}, '초대할 친구가 더 없어요.')], async () => { for (const x of checks.filter((x) => x.input.checked)) { await c.invite(r.id, x.user); if (roomId(guestId)) await c.invite(guestId, x.user); } });
    }, icFriends]);
    const gb = roomId(guestId) ? c.rooms.get(guestId) : undefined;
    if (gb && !gb.invite) more.push(['흔적 받기 설정', () => { // 전체 / 초대한 친구만 / 끄기. 막는 것은 서버(방 규칙)가 한다
      const rule = stateOf(gb, 'm.room.join_rules').join_rule === 'public' ? 'all' : 'invite', p = stateOf(gb, 'm.room.power_levels'), off = Number(p.events_default) >= 100;
      const pick = h('select', { class: 'inp', 'aria-label': '흔적 남길 수 있는 사람' }, ...([['all', '회원 누구나'], ['invite', '초대한 친구만'], ['off', '받지 않기']] as const).map(([v, t]) => h('option', { value: v }, t))); pick.value = off ? 'off' : rule;
      dialog('흔적 받기 설정', [h('label', { class: 'field' }, '흔적 남길 수 있는 사람', pick), h('p', {}, '차단한 사람은 어느 설정이든 들어오지 못해요. 받은 흔적은 지우거나 신고할 수 있어요.')], async () => {
        await c.setState(gb.id, 'm.room.join_rules', { join_rule: pick.value === 'all' ? 'public' : 'invite' });
        await c.setState(gb.id, 'm.room.power_levels', { ...p, events_default: pick.value === 'off' ? 100 : 0 });
        toast('바꿨어요.');
      });
    }, icGear]);
    if (needOf(r) > 0) more.push(['회원 누구나 댓글 허용', async () => { const p = stateOf(r, 'm.room.power_levels'); await c.setState(r.id, 'm.room.power_levels', { ...p, events: { ...record(p.events), ...OPEN } }); }, icChat]);
  }
  const g = roomId(guestId) ? c.rooms.get(guestId) : undefined, traces = g && !g.invite ? events(g).filter((e) => e.type === 'm.room.message' && !e.redacted && !relOf(e).rel_type).slice(-3).reverse() : [];
  const recent = traces.length ? h('section', { class: 'tr-recent', 'aria-label': '최근 흔적' }, h('div', { class: 'tr-h' }, h('h3', {}, '최근 흔적'), h('a', { href: href('board', guestId) }, '모두 보기')), h('ul', {}, ...traces.map((e) => h('li', {}, h('b', {}, raw(nameOf(g!, e.sender))), h('span', {}, ...traceWords(e)))))) : null;
  const best = postStats(events(r)).filter((x) => x.likes + x.comments > 0).sort((a, b) => b.likes + b.comments - a.likes - a.comments).slice(0, 3); // 반응을 받은 글만
  const top = best.length ? h('section', { class: 'tr-recent', 'aria-label': '인기 글' }, h('div', { class: 'tr-h' }, h('h3', {}, '인기 글')), h('ul', { class: 'st-best' }, ...best.map((x) => h('li', {}, h('a', { href: href('story', r.id, x.id) }, h('b', {}, raw(x.title || tr('사진'))), h('small', { class: 'num' }, raw(tr('좋아요 {0} 댓글 {1}').replace('{0}', String(x.likes)).replace('{1}', String(x.comments))))))))) : null;
  const now = Date.now(), mineAll = { roomId: r.id, owner: user, events: events(r) }, ring = rings([mineAll], readSeen(c.account.get(SEEN), now), now)[0], past = ring ?? pastRing(mineAll);
  const write = () => compose(c, r, secret()), face = () => { if (past) viewStories(c, [past], 0, write); else if (own) void import('./talk.ts').then((x) => x.openProfile(c)); else void import('../talk/people.ts').then((x) => x.openFull(c, user, name, r.members[user]?.avatar)); };
  const shelfGo = (x: typeof shelf) => () => { shelf = x; feedView = 'all'; location.hash = '#/story'; };
  return [accountHead(c, r, { user, own, name, face: own ? c.me.avatar : r.members[user]?.avatar, readers, fresh: !!ring?.fresh, today: !!ring }, { write, video: () => uploadVideo(c, () => toast('영상을 올렸어요.')), face, extra, more, chon: () => { feedView = 'list'; location.hash = '#/story'; }, saved: shelfGo('saved'), boards: shelfGo('pins') }), ...(top ? [top] : []), ...(recent ? [recent] : [])];
}
