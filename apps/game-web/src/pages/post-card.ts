/** 커뮤니티·피드에서 함께 쓰는 글 카드: 글쓴이, 사진 묶음, 공감, 투표, 댓글 수 */
import { h, raw } from '../ui/dom.ts';
import { readRich, renderRich, RICH } from '../ui/rich.ts';
import { guardLink } from '../talk/guard/link-ui.ts';
import { readNotice } from '../talk/app/club3.ts';
import { openModal } from '../ui/modal.ts';
import { avatar, time, txnId, dataUrl } from '../talk/session.ts';
import type { MatrixClient, Room } from '../talk/matrix.ts';
import { KitError } from '../talk/kit/errors.ts';
import { relOf, bodyOf, type TEvent } from '../talk/kit/event.ts';
import { POST } from '../talk/kit/community.ts';
import { STORY } from '../talk/kit/feed.ts';
import { TAGS } from '../talk/app/community2.ts';
import { ARTICLE, commentCount } from '../talk/app/blog.ts';
import { fileRow, filesOf, toolBox } from './post-tools.ts';
import { FEELS, feels, pollCount, POLL, VOTE } from './post-count.ts';
import { record, str, strings, action, dialog, field, safeText } from './club.ts';

export async function feel(c: MatrixClient, r: Room, id: string, key: string, mine?: TEvent) {
  if (mine) await c.remove(r.id, mine.event_id, txnId());
  if (!mine || relOf(mine).key !== key) await c.event(r.id, 'm.reaction', { 'm.relates_to': { rel_type: 'm.annotation', event_id: id, key } }, txnId());
}

export const nameOf = (r: Room, user: string) => str(r.members[user]?.name, 80) || user.slice(1).split(':')[0]!;
export const who = (r: Room, user: string, ...sub: (Node | string | null)[]) => h('span', { class: 'pc-who' }, avatar(nameOf(r, user), r.members[user]?.avatar, user), h('span', {}, h('b', {}, raw(nameOf(r, user))), h('small', {}, ...sub)));

const shots = new Map<string, Promise<string>>(); // 다시 그려도 사진이 깜빡이지 않게
export function photoGrid(c: MatrixClient, urls: readonly string[], href?: string) {
  const list = urls.filter((x) => /^mxc:\/\/[\w.:-]+\/[\w-]+$/.test(x)).slice(0, 10), shown = list.slice(0, 4);
  if (!list.length) return null;
  const load = (url: string) => {
    let p = shots.get(url);
    if (!p) { p = c.image(url).then(dataUrl); shots.set(url, p); p.catch(() => shots.delete(url)); if (shots.size > 80) shots.delete(shots.keys().next().value!); }
    const img = h('img', { alt: '첨부 사진', loading: 'lazy' });
    void p.then((src) => { img.src = src; }, () => { img.alt = '사진을 불러오지 못했어요'; });
    return img;
  };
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
  const card = h('article', { class: 'pc' }, h('header', {}, who(r, e.sender, o.flair ? h('em', {}, raw(o.flair)) : null, time(e.origin_server_ts), o.where ? raw(` · ${o.where}`) : null), o.pinned ? h('span', { class: 'pc-pin' }, readNotice(e.content).must ? '필독' : '공지') : null));
  const rich = o.href ? [] : readRich(e.content[RICH]); // 줄여 보이는 목록에서는 그냥 글로
  const text = [o.title ? h('h3', {}, raw(o.title)) : null, rich.length ? renderRich(rich, guardLink) : o.text ? h('p', { class: o.href ? 'pc-text is-cut' : 'pc-text' }, raw(o.text)) : null];
  card.append(...(o.href ? [h('a', { class: 'pc-body', href: o.href }, ...text)] : text.filter((x): x is NonNullable<typeof x> => !!x)));
  const grid = photoGrid(c, o.photos, o.href); if (grid) card.append(grid);
  if (options.length > 1) {
    const p = pollCount(evs, e.event_id, options.length, me);
    card.append(h('div', { class: 'pc-poll' }, ...options.map((x, i) => {
      const pct = p.total ? Math.round((p.count[i]! / p.total) * 100) : 0, b = action(x, async () => { await c.event(r.id, VOTE, { [VOTE]: { post: e.event_id, pick: i } }, txnId()); });
      b.setAttribute('aria-pressed', String(p.mine === i)); b.append(h('progress', { max: 100, value: pct, 'aria-hidden': 'true' }), h('small', {}, `${p.count[i]}표`)); return b;
    }), h('small', {}, `${p.total}명 참여`)));
  }
  const tool = toolBox(c, r, e, evs); if (tool) card.append(tool);
  const files = filesOf(e); if (files.length) card.append(h('div', { class: 'pt-files' }, ...files.map((f) => fileRow(c, f))));
  if (o.tags?.length) card.append(h('div', { class: 'pc-tags' }, ...o.tags.slice(0, 5).map((t) => { const b = action(`#${t}`, async () => { o.onTag?.(t); }); return b; })));
  const pick = action(f.mine ? `${relOf(f.mine).key} ${FEELS.find(([x]) => x === relOf(f.mine!).key)?.[1] ?? ''}` : '공감', async () => {
    const m = openModal(h('div', { class: 'sheet pc-feels' }, h('h2', {}, '공감'), ...FEELS.map(([x, label]) => { const b = action(`${x} ${label}`, async () => { await feel(c, r, e.event_id, x, f.mine); m.close(); }); b.setAttribute('aria-pressed', String(!!f.mine && relOf(f.mine).key === x)); return b; }), action('＋ 다른 공감과 누른 사람', async () => { m.close(); (await import('../talk/feel-pick.ts')).pickFeel(f.mine ? [relOf(f.mine).key!] : [], [...f.who].map(([key, ids]) => ({ key, names: ids.map((u) => nameOf(r, u)) })), (x) => feel(c, r, e.event_id, x, f.mine)); })), { label: '공감 고르기' });
  });
  pick.setAttribute('aria-pressed', String(!!f.mine));
  if (f.total || n) card.append(h('p', { class: 'pc-sum' }, f.total ? h('span', {}, `${f.top.join('')} ${f.total}`) : h('span', {}), n ? h('span', {}, `댓글 ${n}`) : null));
  card.append(h('footer', {}, pick, o.comment === false ? null : action('댓글', async () => { writeComment(c, r, e.event_id); }), ...(o.more ?? [])));
  return card;
}
export function writeComment(c: MatrixClient, r: Room, postId: string) {
  const body = field('댓글', 1000, true);
  dialog('댓글 쓰기', [body], async () => {
    const text = safeText(r, c.session.userId, body.value.trim()); if (!text) throw new KitError('required', '댓글을 넣어 주세요.');
    const { commentContent } = await import('../talk/kit/community.ts'); await c.event(r.id, 'm.room.message', commentContent(postId, text), txnId());
  });
}
/** 글의 댓글 (오래된 순) */
export const commentsOf = (evs: readonly TEvent[], id: string) => evs.filter((x) => !x.redacted && x.type === 'm.room.message' && relOf(x).rel_type === 'm.thread' && relOf(x).event_id === id && typeof x.content.body === 'string');

/** 게시판 글 하나를 카드 내용으로 */
export function boardCard(e: TEvent): Pick<CardOpts, 'title' | 'text' | 'photos' | 'tags'> {
  const title = str(record(e.content[POST]).title, 100), body = bodyOf(e), a = record(e.content[ARTICLE]);
  return { title, text: body.startsWith(`${title}\n`) ? body.slice(title.length).trim() : body, photos: strings(a.photos, 10), tags: strings(e.content[TAGS], 5) };
}
export const storyPhotos = (e: TEvent) => { const p = record(e.content[STORY]).photos; return Array.isArray(p) ? p.map((x) => str(record(x).url, 200)).filter(Boolean) : []; };
