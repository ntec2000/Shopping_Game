/**
 * 글 아래 단추 줄: 하트, 댓글, 리포스트, 보내기. 댓글 창과 리포스트(원글 상자)도 여기에 있다.
 * 리포스트는 글을 베끼지 않는다. 원글의 자리(방, 글 번호)만 내 스토리에 남기고, 볼 때마다 원글을 그대로 가져와 보인다.
 * 그래서 리포스트한 사람이 남의 글을 고칠 수 없고, 원작자가 고치거나 지우면 여기에도 그대로 나타난다.
 */
import { h, raw, toast, tr } from '../ui/dom.ts';
import { icChat, icHeart, icon } from '../ui/icons.ts';
import { openModal } from '../ui/modal.ts';
import { avatar, client, dataUrl, message, paint, time, txnId } from '../talk/session.ts';
import { kindOf, stateOf, type MatrixClient, type Msg, type Room } from '../talk/matrix.ts';
import { blockedOf } from '../talk/friends.ts';
import { KitError } from '../talk/kit/errors.ts';
import { bodyOf, relOf, type TEvent } from '../talk/kit/event.ts';
import { STORY } from '../talk/kit/feed.ts';
import { ARTICLE, canShare, commentCount, REPOST, repostOf, repostPost, type RepostRef } from '../talk/app/blog.ts';
import { OPTS, readOpts } from '../talk/app/story-opts.ts';
import { FEELS, feels } from './post-count.ts';
import { action, dialog, events, field, href, ownerOf, photoInput, record, safeText, str, uploadPhotos } from './club.ts';
import { fileRow, filesOf } from './post-tools.ts';
import { boardCard, COMMENT_PHOTO, commentList, commentsOf, commentsOff, feel, nameOf, photoGrid, REPLY_TO, storyPhotos, who } from './post-card.ts';

export { icHeart };
export const icRepost = icon('M7 4L4 7l3 3', 'M4 7h12a3 3 0 0 1 3 3v2', 'M17 20l3-3-3-3', 'M20 17H8a3 3 0 0 1-3-3v-2'), icSend = icon('M4 5h16l-7 15-2.5-7.5z', 'M10.5 12.5L20 5'), icPhoto = icon('M4 5h16v14H4z', 'M4 16l5-5 4 4 3-3 4 4', 'M15.5 9h.01'), icPen = icon('M4 20l1-4L16 5l3 3L8 19z');
const fail = (e: unknown) => toast(message(e), 'err');

/** 이 글의 리포스트: 한 사람 한 번 */
export function reposts(evs: readonly TEvent[], id: string, me: string) {
  const by = new Map<string, TEvent>(); for (const e of evs) { const r = relOf(e); if (e.type === 'm.reaction' && !e.redacted && r.event_id === id && r.key === REPOST) by.set(e.sender, e); }
  return { total: by.size, mine: by.get(me) };
}
export const isStory = (r: Room) => kindOf(r) === 'story' || stateOf(r, 'm.room.create')[STORY] === true;
/** 누구나 들어올 수 있는 곳: 공개 방이거나, 공개 모임 회원이면 바로 들어오는 게시판 */
const pub = (r: Room) => {
  if (r.encrypted || r.invite) return false; const j = stateOf(r, 'm.room.join_rules'); if (j.join_rule === 'public') return true;
  return j.join_rule === 'restricted' && Array.isArray(j.allow) && j.allow.some((x) => { const s = client?.rooms.get(str(record(x).room_id, 400)); return !!s && stateOf(s, 'm.room.join_rules').join_rule === 'public'; });
};
/** 남에게 옮겨 보여도 되는 글: 누구나 들어올 수 있는 곳의 글이고, 글쓴이가 막지 않았다 */
export const shareable = (r: Room, e: TEvent) => pub(r) && canShare(e, true) /* 누구나 들어올 수 있는 곳이라 '회원만 보기'도 옮겨 보일 수 있다 */ && !(isStory(r) && readOpts(stateOf(r, OPTS)).noRepost);
const myStory = (c: MatrixClient) => [...c.rooms.values()].find((r) => isStory(r) && pub(r) && ownerOf(r) === c.session.userId);

/* ── 원글 ── */
const got = new Map<string, TEvent | 'wait' | 'gone'>();
export interface Origin { room?: Room; e?: TEvent; state: 'ok' | 'wait' | 'gone' | 'far' }
export function originOf(c: MatrixClient, ref: RepostRef): Origin {
  const room = c.rooms.get(ref.roomId); if (!room || room.invite || room.encrypted) return { state: 'far' };
  const near = events(room).find((e) => e.event_id === ref.eventId); if (near) return { room, state: near.redacted ? 'gone' : 'ok', e: near.redacted ? undefined : near };
  const had = got.get(ref.eventId); if (had) return typeof had === 'string' ? { room, state: had } : { room, e: had, state: 'ok' };
  got.set(ref.eventId, 'wait'); if (got.size > 300) got.delete(got.keys().next().value!);
  void c.call<Record<string, unknown>>('GET', `/rooms/${encodeURIComponent(ref.roomId)}/event/${encodeURIComponent(ref.eventId)}`).then((x) => {
    const u = record(x.unsigned), rep = record(record(u['m.relations'])['m.replace']), next = rep.sender === x.sender ? record(record(rep.content)['m.new_content']) : {}, content = { ...record(x.content), ...next };
    got.set(ref.eventId, x.event_id === ref.eventId && x.type === 'm.room.message' && !u.redacted_because && typeof content.body === 'string' ? { event_id: ref.eventId, sender: String(x.sender), type: 'm.room.message', origin_server_ts: Number(x.origin_server_ts) || 0, content } : 'gone'); paint();
  }, () => { got.set(ref.eventId, 'gone'); paint(); });
  return { room, state: 'wait' };
}
export const linkTo = (r: Room, id: string) => href(isStory(r) ? 'story' : 'board', r.id, id);
const wordsOf = (r: Room, e: TEvent) => { if (!isStory(r)) return boardCard(e); const a = record(e.content[ARTICLE]), title = str(a.title, 100), body = bodyOf(e); return { title, text: title && body.startsWith(title) ? body.slice(title.length).trim() : body, photos: storyPhotos(e) }; };
/** 리포스트한 글 안에 보이는 원글 상자 */
export function originBox(c: MatrixClient, ref: RepostRef): HTMLElement {
  const o = originOf(c, ref), box = h('section', { class: 'pc-origin', 'aria-label': '리포스트한 원래 글' });
  if (o.state === 'far') { box.append(h('p', {}, '아직 들어가 보지 않은 곳의 글이에요.'), action('원래 글 불러오기', async () => { await c.join(ref.roomId).catch(() => { throw new Error('이 글이 있는 모임에 들어가면 볼 수 있어요.'); }); await c.seen(ref.roomId); }, 'btn--ghost')); return box; }
  if (!o.e || !o.room) { box.append(h('p', {}, o.state === 'wait' ? '원래 글을 불러오는 중이에요.' : '원래 글이 지워졌거나 볼 수 없어요.')); return box; }
  if (blockedOf(c).includes(o.e.sender)) { box.append(h('p', {}, '차단한 사람의 글이에요.')); return box; }
  const w = wordsOf(o.room, o.e), to = linkTo(o.room, ref.eventId), grid = photoGrid(c, w.photos, to), video = filesOf(o.e).find((f) => f.type.startsWith('video/'));
  box.append(who(o.room, o.e.sender, time(o.e.origin_server_ts), isStory(o.room) ? null : raw(` · ${str(o.room.title, 40)}`)), ...(grid ? [grid] : []), ...(video ? [fileRow(c, video, o.e.origin_server_ts, 1)] : []),
    h('a', { class: 'pc-body', href: to }, w.title ? h('h3', {}, raw(w.title)) : null, w.text ? h('p', { class: 'pc-text is-cut' }, raw(w.text)) : null, h('small', {}, '원래 글 보기')));
  return box;
}

/** 리포스트 하기·취소하기 */
export async function openRepost(c: MatrixClient, r: Room, e: TEvent) {
  const me = c.session.userId, ref: RepostRef = repostOf(e) ?? { roomId: r.id, eventId: e.event_id }, mark = reposts(events(r), e.event_id, me).mine;
  if (mark) {
    dialog('리포스트 취소', [h('p', {}, '내 스토리에서 이 리포스트를 지울까요? 원래 글은 그대로 있어요.')], async () => {
      const mine = myStory(c); if (mine) for (const x of events(mine)) if (x.sender === me && !x.redacted && repostOf(x)?.eventId === ref.eventId) await c.remove(mine.id, x.event_id, txnId());
      await c.remove(r.id, mark.event_id, txnId()); toast('리포스트를 취소했어요.');
    }, '취소하기'); return;
  }
  const note = field('하고 싶은 말 (안 써도 돼요)', 500, true); note.rows = 2;
  dialog('내 스토리에 리포스트', [h('p', {}, '원래 글이 글쓴이 이름과 함께 내 스토리에 보여요. 글쓴이가 고치거나 지우면 여기에도 그대로 나타나요.'), originBox(c, ref), note], async () => {
    const now = events(r).find((x) => x.event_id === e.event_id); if (!now || !shareable(r, now)) throw new KitError('noForward', '리포스트할 수 없는 글이에요.');
    const id = myStory(c)?.id ?? await (await import('./story.ts')).makeStory(c), mine = c.rooms.get(id) ?? await c.seen(id); if (!mine) throw new KitError('required', '내 스토리를 여는 중이에요. 잠시 뒤에 다시 눌러 주세요.');
    const text = note.value.trim() ? safeText(mine, me, note.value) : '', w = wordsOf(r, now);
    await c.event(id, 'm.room.message', { ...repostPost(text, ref, w.title || w.text.slice(0, 60)), [STORY]: { short: true } }, txnId());
    await c.event(r.id, 'm.reaction', { 'm.relates_to': { rel_type: 'm.annotation', event_id: e.event_id, key: REPOST } }, txnId()).catch(() => {}); // 세는 표시만 못 남긴 것이라 리포스트는 그대로 둔다
    toast('내 스토리에 리포스트했어요.');
  }, '리포스트');
}
/** 이 글을 친구에게 메시지로 보내기 */
export async function sendTo(c: MatrixClient, r: Room, e: TEvent) {
  const w = wordsOf(r, e), body = `${tr('{0}님의 글').replace('{0}', nameOf(r, e.sender))}: ${(w.title || w.text || tr('사진')).replace(/\s+/g, ' ').slice(0, 80)}\n${location.origin}${location.pathname}${linkTo(r, e.event_id)}`;
  (await import('../talk/room-tools.ts')).openForward(c, { id: e.event_id, sender: c.session.userId, body, ts: Date.now(), content: { msgtype: 'm.text', body } } as Msg);
}

/** 하트, 댓글, 리포스트, 보내기 한 줄. more는 오른쪽 끝에 붙는다 */
export function postBar(c: MatrixClient, r: Room, e: TEvent, evs: readonly TEvent[], o: { quiet: boolean; comment: boolean; more: (HTMLElement | null)[] }) {
  const me = c.session.userId, f = feels(evs, e.event_id, me), n = commentCount(evs, e.event_id), p = reposts(evs, e.event_id, me), share = shareable(r, e);
  const btn = (cls: string, label: string, pic: Node, count: number, run: () => Promise<unknown>, on?: boolean) => { const b = h('button', { type: 'button', class: `pc-act ${cls}`, 'aria-label': tr(label) + (count ? ` ${count}` : ''), ...(on === undefined ? {} : { 'aria-pressed': String(on) }) }, pic, count ? h('span', { class: 'num' }, String(count)) : null); b.addEventListener('click', () => { if (b.disabled) return; b.disabled = true; void run().catch(fail).finally(() => { b.disabled = false; }); }); return b; };
  const mine = f.mine ? relOf(f.mine).key! : '', face = mine && mine !== '❤️' ? h('span', { class: 'pc-act__em', 'aria-hidden': 'true' }, mine) : icHeart();
  return h('footer', { class: 'pc-bar' }, btn('is-heart', mine ? '내 반응 취소' : '좋아요', face, o.quiet ? 0 : f.total, () => feel(c, r, e.event_id, mine || '❤️', f.mine), !!mine),
    o.comment ? btn('', '댓글', icChat(), n, async () => openComments(c, r, e.event_id)) : null,
    share && !(e.sender === me && isStory(r)) ? btn('is-re', p.mine ? '리포스트 취소' : '리포스트', icRepost(), p.total, () => openRepost(c, r, e), !!p.mine) : share && p.total ? h('span', { class: 'pc-act', 'aria-label': tr('리포스트 {0}번').replace('{0}', String(p.total)) }, icRepost(), h('span', { class: 'num' }, String(p.total))) : null,
    share ? btn('', '친구에게 보내기', icSend(), 0, () => sendTo(c, r, e)) : null, h('i', {}), ...o.more);
}
/** 어떤 반응이 몇 개인지. 누르면 반응을 고른다 */
export function feelLine(c: MatrixClient, r: Room, id: string, evs: readonly TEvent[], quiet: boolean) {
  const f = feels(evs, id, c.session.userId), b = h('button', { type: 'button', class: 'pc-feel' }, ...(f.total ? [h('span', { 'aria-hidden': 'true' }, f.top.join('')), quiet ? '' : h('span', { class: 'num' }, tr('{0}명').replace('{0}', String(f.total)))] : []), h('b', {}, '반응 고르기'));
  b.onclick = () => {
    const now = feels(events(r), id, c.session.userId), m = openModal(h('div', { class: 'sheet pc-feels' }, h('h2', {}, '반응'), ...FEELS.map(([x, label]) => { const k = action(`${x} ${tr(label)}${!quiet && now.count.get(x) ? ` ${now.count.get(x)}` : ''}`, async () => { await feel(c, r, id, x, now.mine); m.close(); }); k.setAttribute('aria-pressed', String(!!now.mine && relOf(now.mine).key === x)); return k; }),
      action('＋ 다른 공감과 누른 사람', async () => { m.close(); (await import('../talk/feel-pick.ts')).pickFeel(now.mine ? [relOf(now.mine).key!] : [], quiet ? [] : [...now.who].map(([key, us]) => ({ key, names: us.map((u) => nameOf(r, u)) })), (key) => feel(c, r, id, key, now.mine)); })), { label: '반응' });
  };
  return b;
}

const QUICK = ['❤️', '🙌', '🔥', '👏', '😢', '😍', '😮', '😂'];
/** 댓글 쓰는 칸: 빠른 이모티콘, 답글 대상, 사진(그리기), 글 칸, 게시. big은 게시판 글 아래의 큰 칸 */
export function commentBox(c: MatrixClient, r: Room, postId: string, big = false) {
  const me = c.session.userId; let to: { id: string; name: string } | undefined, photo: File | null = null, busy = false;
  const hint = h('p', { class: 'cs-to', hidden: true }), shown = h('div', { class: 'cs-photo', hidden: true });
  const input = h('textarea', { rows: 1, maxlength: 1000, placeholder: tr(big ? '댓글을 남겨 보세요' : '댓글 달기'), 'aria-label': '댓글 달기' }) as HTMLTextAreaElement, file = photoInput(); file.multiple = false; file.hidden = true;
  const showPhoto = () => { shown.hidden = !photo; if (!photo) { shown.replaceChildren(); return; } const img = h('img', { alt: '붙일 사진' }) as HTMLImageElement; void dataUrl(photo).then((s) => { img.src = s; }); shown.replaceChildren(img, h('button', { type: 'button', 'aria-label': '사진 꾸미기', onclick: async () => { const f = await (await import('../ui/photo-edit.ts')).openEdit(photo!); if (f) { photo = f; showPhoto(); } } }, icPen()), h('button', { type: 'button', 'aria-label': '사진 빼기', onclick: () => { photo = null; showPhoto(); } }, '×')); };
  file.onchange = () => { photo = file.files?.[0] ?? null; file.value = ''; showPhoto(); };
  const grow = () => { input.style.height = 'auto'; input.style.height = `${Math.min(big ? 260 : 120, input.scrollHeight)}px`; }; input.oninput = grow;
  const send = h('button', { type: 'button', class: 'cs-send', onclick: () => {
    if (busy || !input.value.trim() && !photo) return; busy = send.disabled = true;
    void (async () => {
      const text = input.value.trim() ? safeText(r, me, input.value) : '', [url] = photo ? await uploadPhotos(c, r, { files: [photo] }) : [], { commentContent } = await import('../talk/kit/community.ts');
      await c.event(r.id, 'm.room.message', { ...commentContent(postId, text || tr('사진')), ...(to ? { [REPLY_TO]: to.id } : {}), ...(url ? { [COMMENT_PHOTO]: url } : {}) }, txnId());
      input.value = ''; photo = null; to = undefined; hint.hidden = true; showPhoto(); grow();
    })().catch(fail).finally(() => { busy = send.disabled = false; });
  } }, big ? '등록' : '게시') as HTMLButtonElement;
  /** 꾸며 쓰기: 쓰던 글을 그대로 가져가 같은 글쓰기 도구로 */
  const fancy = async () => {
    const [{ richEditor }, { writer }, R, { maskRich }, { commentContent }] = await Promise.all([import('../ui/rich-editor.ts'), import('./club.ts'), import('../ui/rich.ts'), import('../talk/app/safety.ts'), import('../talk/kit/community.ts')]);
    const ed = richEditor({ label: '댓글을 남겨 보세요', start: input.value.trim() ? R.plainRich(input.value) : [], media: {} });
    writer('댓글 꾸미기', [ed.el], ed.bar, async () => {
      const text = ed.text().trim(), rich = maskRich(ed.read()); if (!text) throw new KitError('required', '내용을 넣어 주세요.'); if (text.length > 1000) throw new KitError('invalid', '댓글은 1,000자까지 쓸 수 있어요.');
      await c.event(r.id, 'm.room.message', { ...commentContent(postId, safeText(r, me, text)), ...(R.styled(rich) ? { [R.RICH]: rich } : {}), ...(to ? { [REPLY_TO]: to.id } : {}) }, txnId()); input.value = ''; to = undefined; hint.hidden = true; grow();
    }, '등록'); ed.area.focus();
  };
  return {
    parts: [h('div', { class: 'cs-quick', role: 'group', 'aria-label': '빠른 이모티콘' }, ...QUICK.map((x) => h('button', { type: 'button', onclick: () => { input.setRangeText(x, input.selectionStart, input.selectionEnd, 'end'); grow(); } }, x))), hint, shown,
      h('div', { class: 'cs-write' }, avatar(c.me.name, c.me.avatar, me), input, h('button', { type: 'button', class: 'cs-pic', 'aria-label': '사진 붙이기', onclick: () => file.click() }, icPhoto()), h('button', { type: 'button', class: 'cs-pic cs-fancy', 'aria-label': '글 꾸미기', onclick: () => void fancy().catch(fail) }, '가'), file, send)],
    reply: (id: string, name: string) => { to = { id, name }; hint.hidden = false; hint.replaceChildren(raw(tr('{0}님에게 답글').replace('{0}', name)), h('button', { type: 'button', onclick: () => { to = undefined; hint.hidden = true; } }, '취소')); input.focus(); }, focus: () => input.focus(),
  };
}
/** 댓글 창: 댓글 목록, 댓글마다 하트와 답글, 아래에 빠른 이모티콘 줄과 쓰는 칸 */
export function openComments(c: MatrixClient, r: Room, postId: string, onClose?: () => void) {
  const me = c.session.userId, host = ownerOf(r), off = commentsOff(r, postId), box = commentBox(c, r, postId), list = h('div', { class: 'cs-list', 'aria-live': 'polite' }); let seen = '', timer = 0;
  const draw = () => {
    const evs = events(r), xs = commentsOf(evs, postId), key = evs.length + '|' + xs.map((x) => { const f = feels(evs, x.event_id, me); return `${x.event_id}${f.total}${f.mine?.event_id ?? ''}${bodyOf(x)}`; }).join(); if (key === seen) return; seen = key;
    list.replaceChildren(xs.length ? commentList(c, r, evs, postId, xs, host, box.reply) : h('p', { class: 'bd-empty' }, off ? '이 글은 댓글을 받지 않아요.' : '첫 댓글을 남겨 보세요.'));
  };
  const m = openModal(h('div', { class: 'sheet cs' }, h('h2', {}, '댓글'), list, ...(off ? [] : box.parts)), { label: '댓글', onClose: () => { clearInterval(timer); onClose?.(); } });
  m.box.classList.add('mdl__box--cs'); draw(); timer = window.setInterval(() => { if (client === c) draw(); else m.close(); }, 600);
}
