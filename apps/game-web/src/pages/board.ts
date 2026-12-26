import { blank, clearBtn } from '../ui/blank.ts';
import { whenPick } from '../ui/when-pick.ts';
import { book } from '../talk/later.ts';
import { seen as count } from '../stats/seen.ts';
import { featureOn } from '../ui/features.ts';
import '../club.css';
import { maskRich } from '../talk/app/safety.ts';
import { isT16, TYPE_MARK, typeOf, type T16 } from '../talk/app/type16.ts';
import { h, locale, set, toast, tr, raw as own } from '../ui/dom.ts';
import { icBack, icon, icSearch } from '../ui/icons.ts';
import { storyGrid } from './story-grid.ts';
import { openModal } from '../ui/modal.ts';
import { paint, talkPage, txnId, time } from '../talk/session.ts';
import { kindOf, stateOf, statesOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { board, postContent, commentContent, POST } from '../talk/kit/community.ts';
import { can } from '../talk/kit/groups.ts';
import { KitError } from '../talk/kit/errors.ts';
import { relOf, bodyOf, type TEvent } from '../talk/kit/event.ts';
import { votes, sortHot, withTags, byTag, neighborFeed, TAGS, CHANNEL, GUIDES, guideSet } from '../talk/app/community2.ts';
import { ARTICLE, BOARD, HIGHLIGHT, highlight, topHighlight, POST_KINDS, article, boardRule, levelOf, canDo, readingMinutes, reviewLink, type PostKind } from '../talk/app/blog.ts';
import { openReport } from '../talk/room-tools.ts';
import { postCard, boardCard, commentBody, COMMENT_PHOTO, commentsOf, photoGrid, REPLY_TO, who, nameOf } from './post-card.ts';
import { ANSWER, answerOf } from './post-count.ts';
import { shopNameOf } from '../talk/shop-list.ts';
import { fileInput, toolPicker, uploadFiles } from './post-tools.ts';
import { clipSlot } from './post-clip.ts';
import { forum, likePoint, topicsOf, voteButtons } from './forum.ts';
import { tally } from '../talk/app/forum.ts';
import { commentBox } from './post-bar.ts';
import { adTop } from '../ui/ads.ts';
import { activeNotices, canNudge, FILES, NOTICE, NOTICE_OFF, NUDGE, readNotice, SEEN, seenBy, TOOL } from '../talk/app/club3.ts';
import { flairOf } from './club-home.ts';
import { photoUrls, RICH, styled } from '../ui/rich.ts';
import { richEditor } from '../ui/rich-editor.ts';
import { PAPER, paperPick } from './post-card.ts';
import { inlinePhotos } from './inline-photo.ts';
import { record, str, strings, href, link, field, action, dialog, writer, confirmAction, power, events, safeText, inviteButton, clubGate } from './club.ts';
const icWrite = icon('M4 20l1-4L16 5l3 3L8 19z');

const names: Record<PostKind, string> = { free: '자유 글', question: '질문', review: '후기', photo: '사진', notice: '공지', info: '정보' };
function level(r: Room, me: string) {
  const mine = events(r).filter((e) => e.sender === me && !e.redacted && e.type === 'm.room.message');
  const joined = r.state.get(`m.room.member|${me}`)?.origin_server_ts ?? Date.now();
  const manual = record(stateOf(r, 'com.kkakkabatalk.level').users)[me];
  return levelOf({ days: Math.max(0, Math.floor((Date.now() - joined) / 86400000)), read: strings(r.mine.get('com.kkakkabatalk.read')?.ids, 1000).length, posts: mine.filter((e) => !relOf(e).rel_type).length, likes: Math.max(0, [...votes(events(r)).entries()].filter(([id]) => mine.some((e) => e.event_id === id)).reduce((s, [, x]) => s + x.up, 0)), sanctioned: false }, Number.isInteger(manual) && Number(manual) >= 0 && Number(manual) <= 3 ? Number(manual) : 0);
}
function rule(r: Room) {
  const raw = stateOf(r, BOARD);
  const kinds = strings(raw.kinds).filter((x): x is PostKind => POST_KINDS.includes(x as PostKind));
  return boardRule(kinds.length ? kinds : [...POST_KINDS], ['photo'], typeof raw.minLevel === 'number' && Number.isInteger(raw.minLevel) ? raw.minLevel : 0, strings(raw.rules, 10));
}
/** boards를 주면 어느 게시판에 올릴지 고른다 (커뮤니티 첫 화면) */
export async function write(c: MatrixClient, boards: readonly Room[]) {
  const me = c.session.userId, canLater = await c.supportsSchedule().catch(() => false);
  const where = h('select', { 'aria-label': '올릴 게시판' }, ...boards.map((x) => h('option', { value: x.id }, own(str(x.title, 60))))); where.value = boards[0]!.id;
  const tool = toolPicker(c), files = fileInput(), later = canLater ? whenPick(await c.scheduleLimit()) : null;
  const top = boards.reduce((a, b) => power(b, me) > power(a, me) ? b : a), r0 = boards[0]!;
  const title = field('제목', 80), pics = inlinePhotos(c, () => ed), clip = clipSlot(c), canPhoto = canDo(level(r0, me).lv, 'photo') || power(r0, me) >= 50, ed = richEditor({ label: '내용', media: { ...(canPhoto ? { ...pics.media, video: clip.pick } : {}), file: () => { extra.open = true; files.click(); }, review: () => { if ([...kind.options].some((o) => o.value === 'review')) { kind.value = 'review'; kind.dispatchEvent(new Event('change')); } extra.open = true; store.focus(); } } }), tag = field('꼬리표 (쉼표로 구분)', 100), store = field('후기에 연결할 매장 아이디 (선택)', 40);
  const rating = h('select', { 'aria-label': '후기 별점' }, ...[5, 4, 3, 2, 1].map((n) => h('option', { value: n }, `${n}점`)));
  const kind = h('select', { 'aria-label': '글 종류' }, ...rule(r0).kinds.filter((k) => k !== 'notice' || power(top, me) >= 50).map((k) => h('option', { value: k }, names[k])));
  const extra = h('details', { class: 'pc-more' }, h('summary', {}, '파일, 꼬리표, 후기'), h('label', {}, '파일', files), tag, store, rating,  h('p', {}, '매장 연결은 후기에서만 가능해요. 실제 서버의 내 방문 도장을 확인하며, 글 내용은 쇼핑 서버로 보내지 않아요.'));
  const picked = new Set<string>(), tagRow = h('div', { class: 'pc-pills' }), showTags = () => {
    const b = c.rooms.get(where.value), list = b ? topicsOf(b, parentOf(c, b)) : []; picked.clear();
    set(tagRow, ...list.map((t) => { const x = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => { if (picked.has(t)) picked.delete(t); else picked.add(t); x.setAttribute('aria-pressed', String(picked.has(t))); } }, own(tr(t))); return x; }));
  };
  where.onchange = showTags; showTags();
  const call = h('input', { type: 'checkbox', 'aria-label': '공지로 올리고 읽은 사람 보기' }), leader = power(top, me) >= 50;
  const must = h('input', { type: 'checkbox', 'aria-label': '필독: 확인 단추를 눌러야 읽은 것으로 세기' }), days = h('select', { class: 'inp', 'aria-label': '공지 기간' }, ...([[0, '내릴 때까지'], [1, '1일'], [7, '7일'], [30, '30일']] as const).map(([v, t]) => h('option', { value: v }, t)));
  const people = Object.keys(r0.members).filter((u) => u !== me && r0.members[u]!.membership === 'join').slice(0, 300).map((u) => ({ u, el: h('input', { type: 'checkbox' }) }));
  const noticeBox = h('div', { class: 'bd-notice', hidden: true }, h('label', {}, must, '필독: 확인 단추를 눌러야 읽은 것으로 세기'), days, h('details', {}, h('summary', {}, '받을 사람 고르기 (안 고르면 모두)'), h('p', {}, '글은 게시판 회원 모두 볼 수 있고, 고른 사람만 읽었는지 세요.'), ...people.map((x) => h('label', {}, x.el, own(nameOf(r0, x.u))))));
  call.addEventListener('change', () => { noticeBox.hidden = !call.checked; });
  title.classList.add('wr-title'); const guest = kindOf(r0) === 'guestbook', paper = paperPick(ed.area);
  const stamps = guest ? h('div', { class: 'cm-emo', role: 'group', 'aria-label': '도장' }, ...['🌸', '⭐', '💌', '🍀', '🎈', '🐾', '☕', '🌈'].map((x) => h('button', { type: 'button', onclick: () => { ed.area.focus(); document.execCommand('insertText', false, x); } }, x))) : null;
  writer(guest ? '흔적 남기기' : '글 쓰기', [...(boards.length > 1 ? [where] : []), title, ed.el, ...(guest ? [stamps!] : [kind]), paper.el, tagRow, ...(canPhoto ? [clip.el, pics.input] : [h('p', {}, '일반 등급부터 사진을 올릴 수 있어요.')]), tool.el, ...(leader ? [h('label', {}, call, '공지로 올리고 읽은 사람 보기'), noticeBox] : []), extra, ...(later ? [h('section', { class: 'when-box' }, h('h3', {}, '올릴 때'), later.el)] : [])], ed.bar, async () => {
    const r = c.rooms.get(boards.length > 1 ? where.value : r0.id); if (!r) throw new KitError('invalid', '게시판을 찾을 수 없어요.');
    const lv = level(r, me), extraTool = tool.read(), at = later?.value() ?? 0; if (extraTool?.name) safeText(r, me, extraTool.name);
    if (r.encrypted || r.invite) throw new KitError('invalid', '이 방에는 글을 쓸 수 없어요.');
    const t = safeText(r, c.session.userId, title.value), first = ed.read(), b = safeText(r, c.session.userId, ed.text()) || (photoUrls(first).length ? tr('사진') : clip.has() ? tr('영상') : '');
    const tags = [...picked, ...tag.value.split(',')].map((x) => x.trim().slice(0, 16)).filter(Boolean).slice(0, 5);
    let review: { storeId: string; rating: number } | undefined;
    if (store.value.trim()) {
      if (kind.value !== 'review' || !/^[\w-]{1,40}$/.test(store.value.trim())) throw new KitError('invalid', '후기 종류와 매장 아이디를 확인해 주세요.');
      const { api } = await import('../api/index.ts');
      if (api.mode !== 'http') throw new KitError('invalid', '실제 쇼핑 서버 연결 후 매장 후기를 연결할 수 있어요.');
      const stamps = await api.stamps();
      const stores = (Array.isArray(stamps.stores) ? stamps.stores : []).filter((x) => typeof x.storeId === 'string' && (Number.isFinite(x.stamps) && x.stamps > 0 || Number.isFinite(x.rewards) && x.rewards > 0)).map((x) => x.storeId);
      const checked = reviewLink(store.value.trim(), undefined, stores, []);
      review = { storeId: checked.storeId, rating: Number(rating.value) };
    }
    const input = { kind: kind.value as PostKind, title: t, body: b, tags, membersOnly: true, review };
    // 사진 업로드 전에 글 권한과 필수 내용을 확인한다.
    article({ ...rule(r), needPhoto: [] }, input, lv.lv, power(r, c.session.userId));
    const { rich, urls } = await pics.send(r, first), docs = [...await clip.send(), ...await uploadFiles(c, files)];
    const content = article(rule(r), { ...input, photos: urls }, lv.lv, power(r, c.session.userId));
    safeText(r, c.session.userId, content.body);
    const mine16 = typeOf(c.me.extra), full = { ...withTags({ ...postContent(t, b), ...content }, tags, tags), ...(mine16 && !guest ? { [TYPE_MARK]: mine16 } : {}), ...(extraTool ? { [TOOL]: extraTool } : {}), ...(docs.length ? { [FILES]: docs } : {}), ...(styled(rich) ? { [RICH]: maskRich(rich) } : {}), ...(guest || paper.value() !== 'plain' ? { [PAPER]: paper.value() } : {}),
      ...(call.checked && power(r, me) >= 50 ? { [NOTICE]: { must: must.checked, until: Number(days.value) ? (at || Date.now()) + Number(days.value) * 86_400_000 : 0, to: people.filter((x) => x.el.checked).map((x) => x.u), later: at > 0 } } : {}) };
    if (at) { await book(c, r.id, full, at); toast('정한 시각에 올라가요. 메뉴의 예약함에서 볼 수 있어요.'); return; }
    const sent = await c.event(r.id, 'm.room.message', full, txnId());
    if (call.checked && sent && power(r, me) >= 50) await c.setPinned(r.id, { pinned: [...r.pinned, sent].slice(-100) });
  });
}

/** 글 하나에 할 수 있는 일: 공지, 인용, 신고, 삭제 */
function postMenu(c: MatrixClient, r: Room, e: TEvent, title: string) {
  const me = c.session.userId, id = r.id, m = r.msgs.find((x) => x.id === e.event_id), list: HTMLElement[] = [], close = () => menu.close();
  const add = (label: string, fn: () => Promise<unknown>) => list.push(action(label, async () => { close(); await fn(); }));
  if (title) {
    add('문장에 형광펜 긋기', async () => {
      const text = boardCard(e).text, parts = text.match(/[^.!?\n]+[.!?]*/g)?.map((x) => x.trim()).filter((x) => x.length > 3).slice(0, 40) ?? [];
      const sheet = openModal(h('div', { class: 'sheet pc-lines' }, h('h2', {}, '마음에 든 문장을 골라 주세요'), ...parts.map((x) => h('button', { type: 'button', onclick: () => { void (async () => { const at = text.indexOf(x); await c.event(id, HIGHLIGHT, highlight(e.event_id, text, at, Math.min(at + x.length, at + 500), true), txnId()); sheet.close(); })().catch(() => toast('저장하지 못했어요.', 'err')); } }, own(x)))), { label: '형광펜' });
    });
    if (can('pin', power(r, me), 0, Number(stateOf(r, 'm.room.power_levels').state_default) || 50)) {
      const on = noticesOf(r, events(r)).includes(e.event_id);
      add(on ? '공지 해제' : '공지 고정', async () => { const rest = r.pinned.filter((x) => x !== e.event_id); if (on && readNotice(e.content).later) await c.event(id, NOTICE_OFF, { post: e.event_id }, txnId()); if (!on || rest.length < r.pinned.length) await c.setPinned(id, { pinned: on ? rest : [...rest, e.event_id].slice(-100) }); });
    }
    const parent = parentOf(c, r);
    if (parent && power(parent, me) >= 50) add('안내에 넣기', async () => {
      const name = field('안내 이름 (예: 처음 오신 분께)', 40);
      dialog('안내에 넣기', [name, h('p', {}, '같은 이름의 안내가 있으면 그 뒤에 이어 붙여요.')], async () => {
        const state = stateOf(parent, GUIDES), list = guidesOf(state), old = list.find((g) => g.title === name.value.trim());
        await c.setState(parent.id, GUIDES, guideSet({ list }, name.value, [...(old?.items ?? []), `${id}|${e.event_id}`]));
      });
    });
  }
  if (title) add('공유', async () => { // 제목과 첫 줄, 글 주소를 휴대폰 공유 창(또는 복사)으로. 비공개 게시판 글은 회원만 열린다
    const card = boardCard(e), text = `${title}\n${card.text.split('\n').find((x) => x.trim())?.slice(0, 80) ?? ''}`.trim();
    await (await import('../ui/referral.ts')).shareWithRef(title, href('board', id, e.event_id), text); // 친구 초대하기와 같은 코드가 실린다. 비공개 게시판 글은 가입·초대된 회원만 열린다
  });
  if (m) add('신고', async () => { openReport(c, r, m); });
  if (e.sender === me) add('고치기', async () => { (await import('./post-edit.ts')).editPost(c, r, e, boardEvents(r)); });
  if (e.sender === me || can('redactOthers', power(r, me), 0, Number(stateOf(r, 'm.room.power_levels').redact) || 50)) add('삭제', async () => { confirmAction('이 글을 모두에게서 삭제할까요? 되돌릴 수 없어요.', async () => { await (await import('../talk/unsend.ts')).removePost(c, id, e.event_id, e.content); if (title) location.hash = href('board', id); }); });
  const menu = openModal(h('div', { class: 'sheet pc-menu' }, ...list), { label: '글 메뉴' });
}
const ONBOARD_KIND: Record<string, string> = { notice: '공지', forum: '주제별', text: '자유' };
export function parentOf(c: MatrixClient, r: Room) { const p = statesOf(r, 'm.space.parent').find((e) => e.content.canonical === true); return p ? c.rooms.get(p.state_key) : undefined; }
export const guidesOf = (state: Record<string, unknown>) => (Array.isArray(state.list) ? state.list : []).map((g) => ({ title: str(record(g).title, 40), items: strings(record(g).items, 30) })).filter((g) => g.title);
/** 읽을 수 있는 글만: 모양이 틀린 글은 그리지 않는다 */
export const boardEvents = (r: Room) => events(r).filter((e) => {
  if (e.type !== 'm.room.message') return true;
  const title = record(e.content[POST]).title;
  if (title !== undefined && record(stateOf(r, CHANNEL)).kind === 'notice' && power(r, e.sender) < 50) return false; // 공지 게시판 글은 운영진 것만
  return (title === undefined || (typeof title === 'string' && title.length <= 100)) && typeof e.content.body === 'string' && e.content.body.length <= 21000;
});
export const noticesOf = (r: Room, evs: readonly TEvent[]) => activeNotices(evs, strings(r.pinned, 100), (u) => power(r, u) >= 50, Date.now());
const pill = (label: string, on: boolean, fn: () => void, user = false) => h('button', { type: 'button', 'aria-pressed': String(on), onclick: fn }, user ? own(label) : label);

type View = 'list' | 'gallery' | 'days';
const viewOf = (id: string): View => { try { const v = localStorage.getItem(`kkb-view:${id}`); return v === 'gallery' || v === 'days' ? v : 'list'; } catch { return 'list'; } };
const keepView = (id: string, v: View) => { try { localStorage.setItem(`kkb-view:${id}`, v); } catch { /* 기억 못 해도 된다 */ } };
export function boardPage(id: string, eventId?: string) {
  const search = field('게시판 안에서 검색', 100), list = h('div', { class: 'pc-list' }), seen = new Set<string>(), told = new Set<string>();
  let box: ReturnType<typeof commentBox> | null = null, boxOf: unknown = null; const ad = adTop(3), rows = forum((v) => { view = v; keepView(id, v); paint(); });
  let tag = '', kind = '', hot = false, talky = false, shown = 100; // 100개씩 더 보기
  let view = viewOf(id); // 목록·사진·날짜별 (게시판마다 기기에 기억)
  return talkPage('게시판', (c) => {
    const r = c.rooms.get(id), root = h('div', { class: 'club bd' });
    if (!r || r.encrypted || !['board', 'market', 'guestbook'].includes(kindOf(r))) { root.append(h('p', {}, '열 수 없는 게시판이에요.'), link('커뮤니티', '#/club')); return [root]; }
    const gate = clubGate(c, r); if (gate) { root.append(h('h2', {}, own(str(r.title, 80))), gate); return [root]; }
    if (r.invite) { root.append(h('h2', {}, own(str(r.title, 80))), inviteButton(c, r)); return [root]; }
    if (kindOf(r) === 'market') { root.append(h('h2', {}, own(str(r.title, 80))), link('장터 열기', `#/market-talk/${encodeURIComponent(r.id)}`)); return [root]; }
    const me = c.session.userId, evs = boardEvents(r), byId = new Map(evs.map((e) => [e.event_id, e]));
    const parent = parentOf(c, r), meta = record(stateOf(r, CHANNEL)), preset = strings(meta.tags, 20);
    const locked = meta.kind === 'notice' && power(r, me) < 50;
    if (kindOf(r) === 'board' && power(r, me) < 100) { count('board', id, 'view'); if (eventId && byId.has(eventId)) count('board', id, 'read', eventId); }
    if (!eventId) {
      const posts = board(evs, noticesOf(r, evs)), lv = level(r, me), score = votes(evs);
      const guest = kindOf(r) === 'guestbook'; root.append(h('header', { class: 'bd-head' }, h('div', {}, h('h2', {}, guest ? tr('흔적 남기기') : own(str(r.title, 80))), h('small', {}, ...(ONBOARD_KIND[str(meta.kind)] ? [ONBOARD_KIND[str(meta.kind)]!, ' · '] : []), `글 ${posts.length}개 · 내 등급 ${lv.name}`)), parent ? link('모임 홈', href('club', parent.id)) : null));
      const admin = () => {
      if (kindOf(r) === 'board' && power(r, me) >= 100 && featureOn('stats')) root.append(link('게시판 통계', `#/insight?k=board&s=${encodeURIComponent(id)}`));
      if (power(r, me) >= 50) root.append(action('회원 등급 지정', async () => {
        const who = h('select', { 'aria-label': '회원' }, ...Object.keys(r.members).filter((u) => r.members[u]?.membership === 'join').map((u) => h('option', { value: u }, own(nameOf(r, u))))), select = h('select', { 'aria-label': '등급' }, ...['새내기', '일반', '정회원', '우수회원'].map((name, i) => h('option', { value: i }, name)));
        dialog('회원 등급', [who, select], async () => {
          if (r.members[who.value]?.membership !== 'join') throw new KitError('invalid', '가입한 회원을 골라 주세요.');
          await c.setState(r.id, 'com.kkakkabatalk.level', { users: { ...record(stateOf(r, 'com.kkakkabatalk.level').users), [who.value]: Number(select.value) } });
        });
      }));
      };
      if (!guest && view === 'list') {
        if (locked) root.append(h('p', { class: 'bd-note' }, '운영진만 글을 쓰는 게시판이에요. 댓글과 공감은 누구나 남길 수 있어요.'));
        const near = parent ? statesOf(parent, 'm.space.child').map((x) => c.rooms.get(x.state_key)).filter((x): x is Room => !!x && !x.invite && !x.encrypted && kindOf(x) === 'board' && power(parent, me) >= Number(record(stateOf(x, CHANNEL)).minRole ?? 0)) : [r];
        root.append(rows(c, [r], parent, near, id)); root.classList.add('is-forum'); admin(); return [root];
      }
      if (locked) root.append(h('p', { class: 'bd-note' }, '운영진만 글을 쓰는 게시판이에요. 댓글과 공감은 누구나 남길 수 있어요.'));
      let go: HTMLElement | null = null; if (!locked) { const b = action(guest ? '흔적 남기기' : '글 쓰기', async () => { await write(c, [r]); }); if (guest) { b.classList.add('bd-go'); root.append(b); } else { b.className = 'fm-write'; b.prepend(icWrite()); go = b; } }
      const tags = [...new Set([...preset, ...evs.flatMap((e) => e.redacted ? [] : strings(e.content[TAGS], 5))])].slice(0, 20), kinds = [...new Set(posts.map((p) => str(record(byId.get(p.id)!.content[ARTICLE]).kind)).filter((x): x is PostKind => x in names))];
      const kinds16 = [...new Set(posts.map((p) => byId.get(p.id)!.content[TYPE_MARK]).filter(isT16))].sort(), my16 = typeOf(c.me.extra); let only16: T16 | '' = '';
      const typePick = h('select', { class: 'bd-type', 'aria-label': '성격 유형으로 보기', onchange: () => { only16 = typePick.value as T16 | ''; show(); } }, h('option', { value: '' }, '성격 유형'), ...kinds16.map((t) => h('option', { value: t }, t === my16 ? tr('{0} (나와 같음)').replace('{0}', t) : t)));
      const bar = h('div', { class: 'bd-bar' }), show = () => {
        const pick = (v: View) => { view = v; keepView(id, v); show(); };
        set(bar, h('div', { class: 'fm-tabs', role: 'group', 'aria-label': '보기' }, ...([['list', '목록'], ['gallery', '사진'], ['days', '날짜별']] as const).map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(view === v), onclick: () => pick(v) }, t))), h('div', { class: 'pc-pills' }, pill('최신순', !hot && !talky, () => { hot = talky = false; show(); }), pill('인기순', hot, () => { hot = true; talky = false; show(); }), pill('댓글 많은 순', talky, () => { talky = true; hot = false; show(); }),
          ...(kinds.length > 1 ? kinds.map((k) => pill(names[k], kind === k, () => { kind = kind === k ? '' : k; show(); })) : []),
          ...(kinds16.length ? [typePick] : []), ...tags.map((t) => pill(`#${t}`, tag === t, () => { tag = tag === t ? '' : t; show(); }, true))));
        const q = search.value.trim().toLowerCase(), tagged = tag ? new Set(byTag(evs, tag).map((e) => e.event_id)) : null;
        const found = posts.filter((p) => (!tagged || tagged.has(p.id)) && (!kind || record(byId.get(p.id)!.content[ARTICLE]).kind === kind) && (!only16 || byId.get(p.id)!.content[TYPE_MARK] === only16) && (!q || `${p.title} ${bodyOf(byId.get(p.id)!)}`.toLowerCase().includes(q)));
        const safety = new Set(byTag(evs, '안전 알림').map((e) => e.event_id));
        const sorted = hot ? sortHot(found, score) : talky ? [...found].sort((a, b) => b.comments - a.comments || b.ts - a.ts) : [...found].sort((a, b) => b.ts - a.ts);
        const urgent = new Map(neighborFeed(sorted.map((p) => ({ id: p.id, board: safety.has(p.id) ? 'safety' as const : 'free' as const, ts: p.ts })), Date.now()).map((p, i) => [p.id, i]));
        if (safety.size && !hot && !talky) sorted.sort((a, b) => urgent.get(a.id)! - urgent.get(b.id)!); // 안전 알림은 사흘 동안 맨 위
        const rank = (p: (typeof posts)[number]) => p.pinned ? readNotice(byId.get(p.id)!.content).must ? 2 : 1 : 0; sorted.sort((a, b) => rank(b) - rank(a)); // 필독, 공지, 나머지
        const none = () => q || tag || kind || only16 ? blank(icSearch, '찾는 글이 없어요.', '', clearBtn(() => { search.value = tag = kind = only16 = typePick.value = ''; show(); })) : blank(icWrite, '첫 글을 남겨 보세요.');
        if (view === 'gallery') { set(list, storyGrid(c, sorted.map((p) => ({ id: p.id, photos: boardCard(byId.get(p.id)!).photos, e: byId.get(p.id)!, pinned: p.pinned })), (pid) => { location.hash = href('board', id, pid); })); return; }
        if (view === 'days') {
          const byDay = new Map<string, typeof sorted>(); for (const p of [...sorted].sort((a, b) => b.ts - a.ts)) { const d = new Date(p.ts).toLocaleDateString(locale(), { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' }); byDay.set(d, [...(byDay.get(d) ?? []), p]); }
          set(list, ...(byDay.size ? [...byDay].map(([d, ps]) => h('section', { class: 'bd-day' }, h('h3', {}, own(d)), h('ul', {}, ...ps.map((p) => h('li', {}, h('a', { href: href('board', id, p.id) }, own(p.title || bodyOf(byId.get(p.id)!).slice(0, 60)))))))) : [none()]));
          return;
        }
        const more = sorted.length > shown ? h('button', { type: 'button', class: 'btn btn--ghost btn--block', onclick: () => { shown += 100; show(); } }, tr('더 보기 ({0}개 남음)').replace('{0}', String(sorted.length - shown))) : null;
        set(list, ...(sorted.length ? [...sorted.slice(0, shown).map((p) => { const e = byId.get(p.id)!; return postCard(c, r, e, evs, { ...boardCard(e), href: href('board', id, p.id), pinned: p.pinned, flair: parent ? flairOf(parent, e.sender) : '', onTag: (t) => { tag = t; show(); } }); }), ...(more ? [more] : [])]
          : [none()]));
      };
      search.oninput = () => { shown = 100; show(); }; show(); root.append(bar, search, list);
      admin(); if (go) root.append(go);
    } else {
      const e = byId.get(eventId);
      if (!e || e.redacted || !record(e.content[POST]).title) root.append(h('p', {}, '글이 삭제됐거나 아직 불러오지 못했어요.'), link('글 목록', href('board', id)));
      else {
        const a = record(e.content[ARTICLE]), card = boardCard(e), score = tally(evs, me);
        const onNotice = noticesOf(r, evs).includes(eventId), nt = readNotice(e.content);
        const best = topHighlight(evs.filter((x) => x.type === HIGHLIGHT && !x.redacted).map((x) => record(x.content[HIGHLIGHT])).filter((x) => x.post === eventId && typeof x.quote === 'string' && Number.isInteger(x.start)).map((x) => ({ start: x.start as number, end: x.end as number, quote: str(x.quote, 500) })));
        root.append(h('a', { class: 'fm-up2', href: href('board', id) }, icBack(), own(str(r.title, 80) || tr('글 목록'))), postCard(c, r, e, evs, { ...card, pinned: onNotice, flair: parent ? flairOf(parent, e.sender) : '', comment: false, more: [
          action('더 보기', async () => { postMenu(c, r, e, card.title!); }),
        ] }), h('div', { class: 'fm-vote' }, ...voteButtons(c, r, eventId, score(eventId), likePoint())), h('small', { class: 'bd-read' }, `읽는 시간 약 ${readingMinutes(card.text ?? '', card.photos.length)}분`));
        if (onNotice) { // 공지만 누가 읽었는지 남긴다
          const seen = seenBy(evs, eventId, nt.must), all = Object.keys(r.members).filter((u) => r.members[u]!.membership === 'join' && u !== e.sender && (!nt.to.length || nt.to.includes(u))), read = all.filter((u) => seen.includes(u)), not = all.filter((u) => !seen.includes(u));
          root.append(action(`읽은 사람 ${read.length} · 안 읽은 사람 ${not.length}`, async () => { openModal(h('div', { class: 'sheet club' }, h('h2', {}, '공지 읽음 확인'), h('h3', {}, `읽은 사람 ${read.length}`), h('p', {}, own(read.map((u) => nameOf(r, u)).join(', '))), h('h3', {}, `안 읽은 사람 ${not.length}`), h('p', {}, own(not.map((u) => nameOf(r, u)).join(', ')))), { label: '공지 읽음 확인' }); }));
          const ok = () => c.event(id, SEEN, { [SEEN]: { post: eventId, ok: true } }, txnId());
          if (nt.must && all.includes(me)) { const b = h('button', { class: 'btn', type: 'button', disabled: seen.includes(me) }, seen.includes(me) ? '확인했어요' : '공지 확인하기'); b.addEventListener('click', () => { b.disabled = true; ok().catch(() => { b.disabled = false; toast('확인을 보내지 못했어요. 다시 눌러 주세요.', 'err'); }); }); root.append(b); }
          if (nt.until) root.append(h('p', { class: 'bd-note' }, `${time(nt.until)}까지 공지`));
          if (power(r, me) >= 50 && not.length) root.append(action('안 읽은 사람에게 다시 알리기', async () => {
            if (!canNudge(events(r), eventId, Date.now())) throw new KitError('wait', '다시 알리기는 공지마다 하루 한 번이에요.');
            await c.event(id, 'm.room.message', { ...commentContent(eventId, `📢 공지를 확인해 주세요: ${card.title ?? ''}`), [NUDGE]: eventId, 'm.mentions': { user_ids: not.slice(0, 300) } }, txnId()); toast(`${not.length}명에게 다시 알렸어요.`);
          }));
          if (!nt.must && e.sender !== me && !seen.includes(me) && !told.has(eventId)) { told.add(eventId); void c.event(id, SEEN, { [SEEN]: { post: eventId } }, txnId()).catch(() => { told.delete(eventId); }); }
        }
        if (best) root.append(h('blockquote', { class: 'bd-quote' }, h('small', {}, `${best.count}명이 형광펜을 그은 문장`), own(best.quote)));
        const review = record(a.review), store = str(review.storeId, 40);
        if (/^[\w-]{1,40}$/.test(store)) root.append(link('후기 매장 보기', `#/store/${encodeURIComponent(store)}`));
        const asked = record(e.content[POST]).kind === 'question', chosen = asked ? answerOf(evs, eventId, e.sender) : '', comments = commentsOf(evs, eventId).sort((x, y) => Number(y.event_id === chosen) - Number(x.event_id === chosen));
        if (boxOf !== r.id + eventId) { boxOf = r.id + eventId; box = commentBox(c, r, eventId, true); }
        const form = box!, ids = new Set(comments.map((x) => x.event_id)), up = (x: TEvent) => { const p = str(x.content[REPLY_TO], 512); return ids.has(p) ? p : ''; };
        const one = (x: TEvent, re: boolean) => { const pic = str(x.content[COMMENT_PHOTO], 300); return h('li', { class: re ? 'is-re' : undefined },
          h('div', { class: 'fm-cm__top' }, who(r, x.sender, time(x.origin_server_ts), shopNameOf(c, x.sender) ? own(` · 🏪 ${shopNameOf(c, x.sender)}`) : null), h('button', { type: 'button', class: 'fm-cm__more', 'aria-label': '더 보기', onclick: () => { postMenu(c, r, x, ''); } }, '⋯')),
          h('div', { class: 'fm-cm__b' }, x.event_id === chosen ? h('b', { class: 'pc-best' }, '✅ 질문한 사람이 고른 답') : null, commentBody(x), /^mxc:\/\//.test(pic) ? photoGrid(c, [pic]) : null),
          h('div', { class: 'fm-cm__a' }, asked && e.sender === me && x.sender !== me ? action(x.event_id === chosen ? '고른 답 거두기' : '이 답 고르기', async () => { await c.event(id, ANSWER, { [ANSWER]: { post: eventId, pick: x.event_id === chosen ? '' : x.event_id } }, txnId()); }) : null, ...voteButtons(c, r, x.event_id, score(x.event_id)), re ? null : h('button', { type: 'button', class: 'fm-re', onclick: () => form.reply(x.event_id, nameOf(r, x.sender)) }, '답글 쓰기'))); };
        root.append(h('div', { class: 'fm-chead' }, h('h3', {}, '댓글 ', h('b', { class: 'num' }, String(comments.length))), h('button', { type: 'button', class: 'fm-re', onclick: form.focus }, '댓글 쓰기')),
          h('ul', { class: 'fm-cm' }, ...comments.filter((x) => !up(x)).flatMap((x) => [one(x, false), ...comments.filter((y) => up(y) === x.event_id).map((y) => one(y, true))])), h('section', { class: 'fm-box', 'aria-label': '댓글 쓰기' }, ...form.parts), ad, link('글 목록', href('board', id)));
        if (!seen.has(eventId)) { seen.add(eventId); if (e.sender !== me) { const at = location.hash; window.setTimeout(() => { if (location.hash === at && !document.hidden) void import('../talk/talk-points.ts').then((m) => m.evt('browse', eventId)).catch(() => {}); }, 10_000); } const ids = [...new Set([...strings(r.mine.get(READ)?.ids, 1000), eventId])].slice(-1000); void c.setAccount(READ, { ids }, id).catch(() => { seen.delete(eventId); }); }
      }
    }
    if (r.prev) root.append(action('지난 글 더 불러오기', async () => { await c.older(r); }));
    return [root];
  });
}
/** 내가 읽은 글 (방마다) */
export const READ = 'com.kkakkabatalk.read';
