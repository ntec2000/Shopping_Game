/** 커뮤니티·피드에서 함께 쓰는 글 카드: 글쓴이, 사진 묶음, 공감, 투표, 댓글 수 */
import { OPTS, readOpts } from '../talk/app/story-opts.ts';
import { maskRich } from '../talk/app/safety.ts';
import { h, raw, toast, tr } from '../ui/dom.ts';
import { readRich, renderRich, richEditor, styled, RICH } from '../ui/rich.ts';
import { guardLink } from '../talk/guard/link-ui.ts';
import { readNotice } from '../talk/app/club3.ts';
import { openModal } from '../ui/modal.ts';
import { avatar, time, txnId, dataUrl } from '../talk/session.ts';
import { stateOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { openReport } from '../talk/room-tools.ts';
import { KitError } from '../talk/kit/errors.ts';
import { relOf, bodyOf, type TEvent } from '../talk/kit/event.ts';
import { POST } from '../talk/kit/community.ts';
import { STORY } from '../talk/kit/feed.ts';
import { TAGS } from '../talk/app/community2.ts';
import { ARTICLE, commentCount } from '../talk/app/blog.ts';
import { fileRow, filesOf, toolBox } from './post-tools.ts';
import { FEELS, feels, pollCount, POLL, VOTE } from './post-count.ts';
import { editPost, editedMark } from './post-edit.ts';
import { ownerOf, record, str, strings, action, dialog, safeText, photoInput, uploadPhotos, confirmAction } from './club.ts';

export async function feel(c: MatrixClient, r: Room, id: string, key: string, mine?: TEvent) {
  if (mine) await c.remove(r.id, mine.event_id, txnId());
  if (!mine || relOf(mine).key !== key) await c.event(r.id, 'm.reaction', { 'm.relates_to': { rel_type: 'm.annotation', event_id: id, key } }, txnId());
}

export const nameOf = (r: Room, user: string) => str(r.members[user]?.name, 80) || user.slice(1).split(':')[0]!;
export const who = (r: Room, user: string, ...sub: (Node | string | null)[]) => h('span', { class: 'pc-who' },
  h('button', { type: 'button', class: 'pc-who__face', 'aria-label': tr('{0} 프로필 보기').replace('{0}', nameOf(r, user)), onclick: (e: Event) => { e.preventDefault(); e.stopPropagation(); openWho(r, user); } }, avatar(nameOf(r, user), r.members[user]?.avatar, user)),
  h('span', {}, h('b', {}, raw(nameOf(r, user))), h('small', {}, ...sub)));
/** 사진을 누르면 친구가 아니어도 그 회원의 프로필(1촌·흔적·스토리)이 열린다 */
const openWho = (r: Room, user: string) => void Promise.all([import('../talk/people.ts'), import('../talk/session.ts')]).then(([p, s]) => { if (s.client) p.openPerson(s.client, user, nameOf(r, user), r.members[user]?.avatar); });

const shots = new Map<string, Promise<string>>(); // 다시 그려도 사진이 깜빡이지 않게
const shot = (c: MatrixClient, url: string) => {
  let p = shots.get(url);
  if (!p) { p = c.image(url).then(dataUrl); shots.set(url, p); p.catch(() => shots.delete(url)); if (shots.size > 80) shots.delete(shots.keys().next().value!); }
  const img = h('img', { alt: '첨부 사진', loading: 'lazy' });
  void p.then((src) => { img.src = src; }, () => { img.alt = '사진을 불러오지 못했어요'; });
  return img;
};
/** 글 사이 사진 한 장. 누르면 그 사진부터 크게 본다 */
const photoImg = (c: MatrixClient, url: string, all: readonly string[]) => h('button', { type: 'button', class: 'rich-photo__b', 'aria-label': '사진 크게 보기', onclick: () => { openModal(h('div', { class: 'sheet pc-view' }, ...all.slice(Math.max(0, all.indexOf(url))).map((u) => shot(c, u))), { label: '사진' }); } }, shot(c, url));
export function photoGrid(c: MatrixClient, urls: readonly string[], href?: string) {
  const list = urls.filter((x) => /^mxc:\/\/[\w.:-]+\/[\w-]+$/.test(x)).slice(0, 10), shown = list.slice(0, 4);
  if (!list.length) return null;
  const load = (url: string) => shot(c, url);
  return h('div', { class: 'pc-photos', 'data-n': shown.length }, ...shown.map((url, i) => {
    const more = i === 3 && list.length > 4 ? h('i', {}, `+${list.length - 4}`) : null;
    if (href) return h('a', { href, 'aria-label': '글 보기' }, load(url), more);
    const b = h('button', { type: 'button', 'aria-label': '사진 크게 보기' }, load(url), more);
    b.addEventListener('click', () => { openModal(h('div', { class: 'sheet pc-view' }, ...list.slice(i).map(load)), { label: '사진' }); });
    return b;
  }));
}

export interface CardOpts { href?: string; where?: string; title?: string; text: string; photos: readonly string[]; tags?: readonly string[]; flair?: string; pinned?: boolean; onTag?: (tag: string) => void; more?: (HTMLElement | null)[]; comment?: boolean }
/** href가 있으면 목록용(글을 짧게), 없으면 글 화면용 */
export function postCard(c: MatrixClient, r: Room, e: TEvent, evs: readonly TEvent[], o: CardOpts) {
  const me = c.session.userId, f = feels(evs, e.event_id, me), n = commentCount(evs, e.event_id), kind = record(e.content[POLL]), options = strings(kind.options, 6);
  const paperOf = str(e.content[PAPER], 10), card = h('article', { class: PAPERS.some(([v]) => v === paperOf && v !== 'plain') ? `pc tr-paper--${paperOf}` : 'pc' }, h('header', {}, who(r, e.sender, o.flair ? h('em', {}, raw(o.flair)) : null, time(e.origin_server_ts), editedMark(e), o.where ? raw(` · ${o.where}`) : null), o.pinned ? h('span', { class: 'pc-pin' }, readNotice(e.content).must ? '필독' : '공지') : null));
  const rich = o.href ? [] : maskRich(readRich(e.content[RICH])).filter((p) => p.kind !== 'photo' || p.photo!.startsWith('mxc:')), inline = new Set(rich.map((p) => p.photo)); // 줄여 보이는 목록에서는 그냥 글로
  const text = [o.title ? h('h3', {}, raw(o.title)) : null, rich.length ? renderRich(rich, guardLink, (u) => photoImg(c, u, rich.flatMap((p) => p.photo ? [p.photo] : []))) : o.text ? h('p', { class: o.href ? 'pc-text is-cut' : 'pc-text' }, raw(o.text)) : null];
  card.append(...(o.href ? [h('a', { class: 'pc-body', href: o.href }, ...text)] : text.filter((x): x is NonNullable<typeof x> => !!x)));
  const grid = photoGrid(c, o.photos.filter((u) => !inline.has(u)), o.href); // 글 사이에 넣은 사진은 아래에 또 보이지 않는다
  if (grid) card.append(grid);
  if (options.length > 1) {
    const p = pollCount(evs, e.event_id, options.length, me);
    card.append(h('div', { class: 'pc-poll' }, ...options.map((x, i) => {
      const pct = p.total ? Math.round((p.count[i]! / p.total) * 100) : 0, b = action(x, async () => { await c.event(r.id, VOTE, { [VOTE]: { post: e.event_id, pick: i } }, txnId()); });
      b.setAttribute('aria-pressed', String(p.mine === i)); b.append(h('progress', { max: 100, value: pct, 'aria-hidden': 'true' }), h('small', {}, `${p.count[i]}표`)); return b;
    }), h('small', {}, `${p.total}명 참여`)));
  }
  const tool = toolBox(c, r, e, evs); if (tool) card.append(tool);
  const files = filesOf(e); if (files.length) card.append(h('div', { class: 'pt-files' }, ...files.map((f, i) => fileRow(c, f, e.origin_server_ts, files.slice(0, i + 1).filter((x) => /^(image|video|audio)\//.test(x.type)).length))));
  if (o.tags?.length) card.append(h('div', { class: 'pc-tags' }, ...o.tags.slice(0, 5).map((t) => { const b = action(`#${t}`, async () => { o.onTag?.(t); }); return b; })));
  const pick = action(f.mine ? `${relOf(f.mine).key} ${FEELS.find(([x]) => x === relOf(f.mine!).key)?.[1] ?? ''}` : '공감', async () => {
    const m = openModal(h('div', { class: 'sheet pc-feels' }, h('h2', {}, '공감'), ...FEELS.map(([x, label]) => { const b = action(`${x} ${label}`, async () => { await feel(c, r, e.event_id, x, f.mine); m.close(); }); b.setAttribute('aria-pressed', String(!!f.mine && relOf(f.mine).key === x)); return b; }), action('＋ 다른 공감과 누른 사람', async () => { m.close(); (await import('../talk/feel-pick.ts')).pickFeel(f.mine ? [relOf(f.mine).key!] : [], [...f.who].map(([key, ids]) => ({ key, names: ids.map((u) => nameOf(r, u)) })), (x) => feel(c, r, e.event_id, x, f.mine)); })), { label: '공감 고르기' });
  });
  pick.setAttribute('aria-pressed', String(!!f.mine));
  const quiet = ownerOf(r) !== me && readOpts(stateOf(r, OPTS)).hideLikes; // 주인이 좋아요 수를 숨겼다
  if (f.total || n) card.append(h('p', { class: 'pc-sum' }, f.total ? h('span', {}, `${f.top.join('')}${quiet ? '' : ` ${f.total}`}`) : h('span', {}), n ? h('span', {}, `댓글 ${n}`) : null));
  card.append(h('footer', {}, pick, o.comment === false || commentsOff(r, e.event_id) ? null : action('댓글', async () => { writeComment(c, r, e.event_id); }), ...(o.more ?? [])));
  return card;
}
export const PAPER = 'com.kkakkabatalk.paper', PAPERS = [['plain', '흰 종이'], ['dot', '점 종이'], ['grid', '모눈 종이'], ['lined', '줄 종이'], ['kraft', '갈색 종이']] as const;
/** 배경 종이 고르기. 고르면 쓰는 칸(area)에도 바로 보인다 */
export function paperPick(area?: HTMLElement) {
  let now = 'plain'; const el = h('div', { class: 'tr-papers', role: 'radiogroup', 'aria-label': '배경 종이' }, ...PAPERS.map(([v, t], i) => h('label', { class: `tr-paper tr-paper--${v}` }, h('input', { type: 'radio', name: 'paper', value: v, checked: !i, onchange: () => { now = v; for (const [x] of PAPERS) area?.classList.toggle(`tr-paper--${x}`, x === v && x !== 'plain'); } }), t)));
  return { el, value: () => now };
}
export const REPLY_TO = 'com.kkakkabatalk.reply_to', COMMENT_PHOTO = 'com.kkakkabatalk.comment_photo', COMMENTS_OFF = 'com.kkakkabatalk.comments_off';
/** 주인이 댓글을 끈 글 */
export const commentsOff = (r: Room, id: string) => strings(stateOf(r, COMMENTS_OFF).ids, 500).includes(id);
const QUICK = ['😀', '😂', '😍', '👍', '👏', '🙏', '🎉', '😢', '🔥', '💯'];
/** 댓글·답글 쓰기: 이모티콘 한 줄, 사진 한 장 */
export function writeComment(c: MatrixClient, r: Room, postId: string, replyTo?: { id: string; name: string }) {
  if (commentsOff(r, postId)) { toast('이 글은 댓글을 받지 않아요.'); return; }
  // 짧은 글이라 꾸미기는 자주 쓰는 것만(light): 굵게·색·크기·이모티콘·사진. 링크·카드·표는 없다
  const file = photoInput();
  const ed = richEditor({ label: replyTo ? tr(`${replyTo.name}님에게 답글`) : '댓글', light: true, media: { photo: () => file.click() } });
  const emo = h('div', { class: 'cm-emo', role: 'group', 'aria-label': '이모티콘' }, ...QUICK.map((x) => h('button', { type: 'button', onclick: () => { ed.area.focus(); document.execCommand('insertText', false, x); } }, x)));
  dialog(replyTo ? '답글 쓰기' : '댓글 쓰기', [ed.el, emo, file], async () => {
    const text = safeText(r, c.session.userId, ed.text().slice(0, 1000)), rich = ed.read(); if (!text && !file.files?.length) throw new KitError('required', '댓글을 넣어 주세요.');
    const [photo] = await uploadPhotos(c, r, file);
    const { commentContent } = await import('../talk/kit/community.ts');
    await c.event(r.id, 'm.room.message', { ...commentContent(postId, text || tr('사진')), ...(replyTo ? { [REPLY_TO]: replyTo.id } : {}), ...(photo ? { [COMMENT_PHOTO]: photo } : {}), ...(text && styled(rich) ? { [RICH]: maskRich(rich) } : {}) }, txnId());
  });
}
/** 댓글 글: 꾸민 글이면 꾸민 대로(글자로만 그린다), 아니면 글자 그대로 */
function commentBody(x: TEvent): HTMLElement {
  const p = h('div', { class: 'cm-body' }, h('p', {}, raw(bodyOf(x).slice(0, 1000))));
  const ps = x.content[RICH] ? readRich(x.content[RICH]) : []; if (ps.length) p.replaceChildren(renderRich(ps));
  return p;
}
/** 댓글 목록: 답글은 바로 아래 들여서, 댓글마다 좋아요·답글·지우기(쓴 사람·주인)·신고 */
export function commentList(c: MatrixClient, r: Room, evs: readonly TEvent[], postId: string, list: readonly TEvent[], host: string) {
  const me = c.session.userId, ids = new Set(list.map((x) => x.event_id)), parent = (x: TEvent) => { const p = str(x.content[REPLY_TO], 512); return ids.has(p) ? p : ''; };
  const one = (x: TEvent, child: boolean) => {
    const f = feels(evs, x.event_id, me), name = nameOf(r, x.sender), pic = str(x.content[COMMENT_PHOTO], 300), msg = r.msgs.find((m) => m.id === x.event_id);
    return h('li', { class: child ? 'cm-reply' : '' }, who(r, x.sender, time(x.origin_server_ts), editedMark(x)), commentBody(x), /^mxc:\/\//.test(pic) ? photoGrid(c, [pic]) : null,
      h('div', { class: 'cm-acts' }, action(`♥ ${f.total}`, async () => { await feel(c, r, x.event_id, FEELS[0]![0], f.mine); }), child || commentsOff(r, postId) ? null : action('답글', async () => { writeComment(c, r, postId, { id: x.event_id, name }); }),
        x.sender === me ? action('고치기', async () => { editPost(c, r, x, evs); }) : null, x.sender === me || host === me ? action('지우기', async () => { confirmAction('이 댓글을 지울까요?', async () => { await (await import('../talk/unsend.ts')).removePost(c, r.id, x.event_id, x.content); }); }) : msg ? action('신고', async () => { openReport(c, r, msg); }) : null));
  };
  return h('ul', { class: 'pc-comments' }, ...list.filter((x) => !parent(x)).flatMap((x) => [one(x, false), ...list.filter((y) => parent(y) === x.event_id).map((y) => one(y, true))]));
}
/** 글의 댓글 (오래된 순) */
export const commentsOf = (evs: readonly TEvent[], id: string) => evs.filter((x) => !x.redacted && x.type === 'm.room.message' && relOf(x).rel_type === 'm.thread' && relOf(x).event_id === id && typeof x.content.body === 'string');

/** 게시판 글 하나를 카드 내용으로 */
export function boardCard(e: TEvent): Pick<CardOpts, 'title' | 'text' | 'photos' | 'tags'> {
  const title = str(record(e.content[POST]).title, 100), body = bodyOf(e), a = record(e.content[ARTICLE]);
  return { title, text: body.startsWith(`${title}\n`) ? body.slice(title.length).trim() : body, photos: strings(a.photos, 10), tags: strings(e.content[TAGS], 5) };
}
export const storyPhotos = (e: TEvent) => { const p = record(e.content[STORY]).photos; return Array.isArray(p) ? p.map((x) => str(record(x).url, 200)).filter(Boolean) : []; };

const MXC = /^mxc:\/\/[\w.:-]+\/[\w-]+$/;
/** 내 스토리·게시글에 올린 최근 사진 60장. 새 API 없이 받아 둔 글에서만 모은다. 비밀 톡방은 넣지 않는다(공개 글에 잘못 올리지 않게) */
export function myPhotos(c: MatrixClient, me: string): string[] {
  const seen = new Map<string, number>();
  for (const r of c.rooms.values()) {
    if (r.encrypted || r.invite) continue;
    for (const m of r.msgs) {
      if (m.sender !== me || m.deleted) continue;
      const ct = record(m.content), st = record(ct[STORY]);
      for (const u of [...strings(ct.photos, 10), ...(Array.isArray(st.photos) ? st.photos.slice(0, 10).map((p) => str(record(p).url)) : [])]) if (MXC.test(u) && (seen.get(u) ?? 0) < m.ts) seen.set(u, m.ts);
    }
  }
  return [...seen].sort((a, b) => b[1] - a[1]).slice(0, 60).map(([u]) => u);
}
/** 전에 올린 사진에서 10장까지 골라 다시 쓴다. 사진은 하나씩 차례로 불러온다 */
export function pickMine(c: MatrixClient, me: string, onPick: (urls: string[]) => void) {
  const urls = myPhotos(c, me); if (!urls.length) { toast(tr('전에 올린 사진이 없어요.')); return; }
  const chosen = new Set<string>(), go = h('button', { class: 'btn btn--block', type: 'button', disabled: true }, '고른 사진 넣기') as HTMLButtonElement, imgs: [string, HTMLImageElement][] = [];
  const grid = h('div', { class: 'my-photos' }, ...urls.map((u) => {
    const img = h('img', { alt: '전에 올린 사진' }) as HTMLImageElement, b = h('button', { type: 'button', class: 'my-photo', 'aria-pressed': 'false', 'aria-label': '사진 고르기' }, img); imgs.push([u, img]);
    b.addEventListener('click', () => { if (chosen.has(u)) chosen.delete(u); else if (chosen.size < 10) chosen.add(u); else toast(tr('사진은 10장까지예요.')); b.setAttribute('aria-pressed', String(chosen.has(u))); go.disabled = !chosen.size; });
    return b;
  }));
  let open = true; const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '내 사진'), h('p', {}, '내 스토리와 게시글에 올린 최근 사진이에요. 비밀 톡방 사진은 보이지 않아요.'), grid, go), { label: '내 사진', onClose: () => { open = false; } });
  go.addEventListener('click', () => { onPick([...chosen]); m.close(); });
  void (async () => { for (const [u, img] of imgs) { if (!open) return; try { img.src = await c.image(u).then(dataUrl); } catch { img.alt = tr('사진을 불러오지 못했어요'); } } })();
}
