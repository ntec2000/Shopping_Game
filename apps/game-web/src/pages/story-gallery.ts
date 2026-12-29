/** 스토리 갤러리: 화면 가득 세 칸 격자. 위의 탭으로 사진·영상·글을 나눠 본다. 점 세 개에서 격자·블록·목록으로 바꾸고, 고른 모양은 이 기기에 남긴다 */
import { h, locale, raw, set, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { icClose, icon } from '../ui/icons.ts';
import { icMore } from '../talk/menu-ui.ts';
import { dataUrl } from '../talk/session.ts';
import type { MatrixClient, Room } from '../talk/matrix.ts';
import { feed } from '../talk/kit/feed.ts';
import { bodyOf } from '../talk/kit/event.ts';
import { repostOf } from '../talk/app/blog.ts';
import { coverOf } from '../talk/video-cover.ts';
import { action, events, href } from './club.ts';
import { originOf } from './post-bar.ts';
import { storyPhotos } from './post-card.ts';
import { filesOf } from './post-tools.ts';
import { storyGrid, type GridPost } from './story-grid.ts';
import { rowsSheet } from './story-head.ts';
import { masonry } from '../ui/photo-show.ts';
import './story-gallery.css';

type View = 'grid' | 'brick' | 'block' | 'list';
const KEY = 'kkb-gallery', VIEWS: [View, string][] = [['grid', '격자로 보기'], ['brick', '벽돌로 보기 (사진 높이 그대로)'], ['block', '블록으로 보기'], ['list', '목록으로 보기']];
const saved = (): View => { try { return VIEWS.find(([v]) => v === localStorage.getItem(KEY))?.[0] ?? 'grid'; } catch { return 'grid'; } };
const icAdd = icon('M7 3.500h10A3.500 3.500 0 0 1 20.500 7v10a3.500 3.500 0 0 1-3.500 3.500H7A3.500 3.500 0 0 1 3.500 17V7A3.500 3.500 0 0 1 7 3.500z', 'M12 8v8', 'M8 12h8');

/** 고정한 글을 맨 앞에 둔 갤러리 글 목록. 리포스트는 원글의 사진으로 */
export function galleryPosts(c: MatrixClient, r: Room, owner: string): GridPost[] {
  const evs = events(r), by = new Map(evs.map((e) => [e.event_id, e]));
  return feed([{ roomId: r.id, owner, events: evs }], 500).flatMap((it) => {
    const e = by.get(it.id); if (!e) return []; const ref = repostOf(e), from = ref && originOf(c, ref).e;
    return [{ id: it.id, photos: from ? storyPhotos(from) : it.photos.map((p) => p.url), e, pinned: r.pinned.includes(it.id) }];
  }).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.e.origin_server_ts - a.e.origin_server_ts);
}

export type Kind = 'all' | 'photo' | 'video' | 'text';
const KINDS: [Kind, string][] = [['all', '전체'], ['photo', '사진'], ['video', '영상'], ['text', '글']];
const hasVideo = (p: GridPost) => filesOf(p.e).some((f) => f.type.startsWith('video/'));
/** 탭에 맞는 글만. 사진과 영상이 함께 있는 글은 두 탭에 모두 나오고, 영상 탭에서는 영상이 칸이 된다 */
export const ofKind = (posts: readonly GridPost[], k: Kind): GridPost[] => k === 'all' ? [...posts] : k === 'photo' ? posts.filter((p) => p.photos.length) : k === 'video' ? posts.filter(hasVideo).map((p) => ({ ...p, photos: [] })) : posts.filter((p) => !p.photos.length && !hasVideo(p));

/** 전체·사진·영상·글 탭 */
export const kindTabs = (now: () => Kind, pick: (k: Kind) => void): HTMLElement => {
  const all = KINDS.map(([k, label]) => h('button', { type: 'button', 'aria-pressed': String(k === now()), onclick: () => { pick(k); all.forEach((b, i) => b.setAttribute('aria-pressed', String(KINDS[i]![0] === k))); } }, label));
  return h('div', { class: 'gl__tabs', role: 'group', 'aria-label': '스토리 보기' }, ...all);
};

export function openGallery(c: MatrixClient, r: Room, o: { user: string; name: string; kind?: Kind; write?: () => void }) {
  let view = saved(), kind: Kind = o.kind ?? 'all'; const body = h('div', { class: 'gl__body' }), day = new Intl.DateTimeFormat(locale(), { year: 'numeric', month: 'long', day: 'numeric' });
  const leave = (to: string) => { m.close(); location.hash = to; }, toPost = (id: string) => leave(href('story', r.id, id));
  const thumb = (p: GridPost) => { const v = filesOf(p.e).find((f) => f.type.startsWith('video/')); if (!p.photos[0] && !v) return null; const img = h('img', { alt: '' }); void (p.photos[0] ? c.image(p.photos[0]).then(dataUrl) : coverOf(c, v!)).then((s) => { img.src = s; }, () => img.remove()); return img; };
  const draw = () => {
    const posts = ofKind(galleryPosts(c, r, o.user), kind), row = (p: GridPost) => h('button', { type: 'button', onclick: () => toPost(p.id) }, thumb(p), h('span', {}, h('b', {}, raw(bodyOf(p.e).trim().slice(0, 200) || tr('사진'))), h('small', {}, p.pinned ? tr('고정한 글') + ' · ' : '', raw(day.format(p.e.origin_server_ts)))));
    set(body, !posts.length ? h('p', { class: 'bd-empty' }, kind === 'photo' || kind === 'video' ? '아직 올린 사진이나 영상이 없어요.' : '아직 올린 글이 없어요.') : view === 'grid' ? storyGrid(c, posts, toPost, true) : view === 'brick' ? masonry(storyGrid(c, posts, toPost, true)) : h('div', { class: view === 'block' ? 'gl__block' : 'gl__list' }, ...posts.slice(0, 200).map(row)),
      r.prev ? action('지난 글 더 불러오기', async () => { await c.older(r); draw(); }) : null);
  };
  const tabs = kindTabs(() => kind, (k) => { kind = k; draw(); body.scrollTop = 0; });
  const box = h('div', { class: 'wr gl' }, h('header', { class: 'gl__top' }, h('button', { type: 'button', class: 'icon-btn', 'aria-label': '닫기', onclick: () => m.close() }, icClose()), h('h2', {}, raw(o.name)),
    o.write ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': '새 글 올리기', onclick: () => { m.close(); o.write!(); } }, icAdd()) : null,
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': '보는 방식', onclick: () => rowsSheet('보는 방식', [['', VIEWS.map(([v, label]) => [label, () => { view = v; try { localStorage.setItem(KEY, v); } catch { /* 이번만 */ } draw(); }, undefined, v === view ? '지금' : undefined] as const).map((x) => [...x] as [string, () => void, undefined, string | undefined])], ['', [['스토리 화면으로 가기', () => leave(href('story', r.id))]]]]) }, icMore())), tabs, body);
  const m = openModal(box, { label: tr('스토리 갤러리') }); draw();
}
