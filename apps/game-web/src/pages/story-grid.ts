/** 한 사람의 스토리를 세 칸으로 모아 본다. 고정한 글이 맨 앞, 영상에는 재생 표시, 사진이 여러 장이면 장수. 모두 보기에서는 글만 쓴 것도 색 칸으로 */
import { h, locale, raw, svg } from '../ui/dom.ts';
import { bodyOf } from '../talk/kit/event.ts';
import { playVideos, type Clip } from '../talk/video-view.ts';
import { dataUrl } from '../talk/session.ts';
import type { MatrixClient, Msg } from '../talk/matrix.ts';
import type { TEvent } from '../talk/kit/event.ts';
import { openPhotos } from '../talk/photo-view.ts';
import { filesOf } from './post-tools.ts';
import { coverOf } from '../talk/video-cover.ts';
import type { ClubFile } from '../talk/app/club3.ts';

export interface GridPost { id: string; photos: readonly string[]; e: TEvent; pinned: boolean }
const PLAY = 'M7 4.6v14.8a1 1 0 0 0 1.5.86l12-7.4a1 1 0 0 0 0-1.72l-12-7.4A1 1 0 0 0 7 4.6z', PIN = 'M8 3h8a1 1 0 0 1 .8 1.6L15.500 6.300l.6 4.200 2.500 2.200a1 1 0 0 1-.66 1.750H13V20l-1 2-1-2v-5.550H6.060a1 1 0 0 1-.66-1.750l2.500-2.200.6-4.200L7.200 4.600A1 1 0 0 1 8 3z';
/** 사진 위에 바로 얹는 흰 그림 표시 */
const mark = (d: string) => svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d, fill: 'currentColor' }));
const VIDEO = /^video\/(mp4|webm|quicktime)$/;

/** 사진이나 영상이 있는 글만 칸으로. 사진 글은 첫 장, 영상 글은 첫 영상 */
type Cell = GridPost & { url: string; video?: ClubFile; text?: string };
export const gridCells = (posts: readonly GridPost[], all = false): Cell[] => posts.flatMap((p): Cell[] => {
  const v = filesOf(p.e).find((f) => VIDEO.test(f.type));
  return p.photos[0] ? [{ ...p, url: p.photos[0] }] : v ? [{ ...p, url: '', video: v }] : all && bodyOf(p.e).trim() ? [{ ...p, url: '', text: bodyOf(p.e).trim().slice(0, 80) }] : [];
});

export function storyGrid(c: MatrixClient, posts: readonly GridPost[], toPost: (id: string) => void, all = false): HTMLElement {
  const cells = gridCells(posts, all);
  if (!cells.length) return h('p', { class: 'bd-empty' }, '아직 올린 사진이나 영상이 없어요.');
  // 사진 칸끼리는 크게 보기에서 옆으로 넘긴다
  const shots: Msg[] = cells.filter((x) => x.url).map((x) => ({ id: x.id, sender: x.e.sender, body: '', ts: x.e.origin_server_ts, image: { mxc: x.url } }));
  const clips: Clip[] = cells.flatMap((x) => x.video ? [{ url: x.video.url, type: x.video.type, post: x.id }] : []); // 영상 칸끼리는 옆으로 넘긴다
  const see = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { see.unobserve(e.target); const img = e.target.querySelector('img'), url = (e.target as HTMLElement).dataset.u, v = vids.get(e.target); if (img && url) void c.image(url).then(dataUrl).then((s) => { img.src = s; }, () => {}); else if (img && v) void coverOf(c, v).then((s) => { img.src = s; }, () => { img.replaceWith(h('span', { class: 'bd-grid__t' }, raw(words.get(e.target) || ''))); }); } }, { rootMargin: '200px' });
  const words = new Map<Element, string>(), vids = new Map<Element, ClubFile>(); // 영상 칸: 보일 때 표지를 만든다. 못 만들면 까만 칸 대신 글을 보인다
  const grid = h('div', { class: 'bd-grid' }, ...cells.map((x) => {
    const b = h('button', { type: 'button', 'aria-label': x.video ? '영상 보기' : x.text ? '글 보기' : '사진 크게 보기', 'data-u': x.url || undefined, onclick: () => x.text ? toPost(x.id) : x.video ? playVideos(c, clips, clips.findIndex((y) => y.post === x.id), toPost) : openPhotos(c, shots, x.id, toPost, false, undefined, b.querySelector('img')) },
      x.text ? h('span', { class: 'bd-grid__t' }, raw(x.text)) : x.url ? h('img', { alt: '' }) : h('span', { class: 'bd-grid__v' }, h('img', { alt: '' })),
      h('span', { class: 'bd-grid__tag' }, x.pinned ? h('i', { role: 'img', 'aria-label': '고정한 글' }, mark(PIN)) : null, x.video ? mark(PLAY) : null, x.photos.length > 1 ? h('small', { class: 'num' }, raw(`1/${x.photos.length}`)) : null), x.text ? null : h('time', { class: 'num' }, raw(new Date(x.e.origin_server_ts).toLocaleDateString(locale(), { month: 'numeric', day: 'numeric' }))));
    if (x.video) { vids.set(b, x.video); words.set(b, bodyOf(x.e).trim().slice(0, 80)); } see.observe(b); return b;
  }));
  return grid;
}
