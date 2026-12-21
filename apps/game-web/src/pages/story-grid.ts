/** 한 사람의 스토리를 사진·영상만 세 줄로 모아 본다. 고정한 글이 맨 앞, 영상에는 재생 표시 */
import { h, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { dataUrl } from '../talk/session.ts';
import type { MatrixClient, Msg } from '../talk/matrix.ts';
import type { TEvent } from '../talk/kit/event.ts';
import { openPhotos } from '../talk/photo-view.ts';
import { filesOf } from './post-tools.ts';
import type { ClubFile } from '../talk/app/club3.ts';

export interface GridPost { id: string; photos: readonly string[]; e: TEvent; pinned: boolean }
const VIDEO = /^video\/(mp4|webm|quicktime)$/;

/** 사진이나 영상이 있는 글만 칸으로. 사진 글은 첫 장, 영상 글은 첫 영상 */
type Cell = GridPost & { url: string; video?: ClubFile };
export const gridCells = (posts: readonly GridPost[]): Cell[] => posts.flatMap((p): Cell[] => {
  const v = filesOf(p.e).find((f) => VIDEO.test(f.type));
  return p.photos[0] ? [{ ...p, url: p.photos[0] }] : v ? [{ ...p, url: '', video: v }] : [];
});

export function storyGrid(c: MatrixClient, posts: readonly GridPost[], toPost: (id: string) => void): HTMLElement {
  const cells = gridCells(posts);
  if (!cells.length) return h('p', { class: 'bd-empty' }, '아직 올린 사진이나 영상이 없어요.');
  // 사진 칸끼리는 크게 보기에서 옆으로 넘긴다
  const shots: Msg[] = cells.filter((x) => x.url).map((x) => ({ id: x.id, sender: x.e.sender, body: '', ts: x.e.origin_server_ts, image: { mxc: x.url } }));
  const see = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { see.unobserve(e.target); const img = e.target.querySelector('img'); const url = (e.target as HTMLElement).dataset.u; if (img && url) void c.image(url).then(dataUrl).then((s) => { img.src = s; }, () => {}); } }, { rootMargin: '200px' });
  const grid = h('div', { class: 'bd-grid' }, ...cells.map((x) => {
    const b = h('button', { type: 'button', 'aria-label': x.video ? '영상 보기' : '사진 크게 보기', 'data-u': x.url || undefined, onclick: () => x.video ? play(c, x.video.url, x.video.type) : openPhotos(c, shots, x.id, toPost) },
      x.url ? h('img', { alt: '' }) : h('span', { class: 'bd-grid__v' }),
      x.video ? h('span', { class: 'bd-grid__tag', 'aria-hidden': 'true' }, '▶') : null, x.pinned ? h('span', { class: 'bd-grid__pin', 'aria-label': '고정한 글' }, '📌') : null);
    if (x.url) see.observe(b); return b;
  }));
  return grid;
}
function play(c: MatrixClient, mxc: string, type: string) {
  const v = h('video', { class: 'talk-media', controls: true, playsinline: true, autoplay: true, 'aria-label': '영상' }); let url = '';
  void c.media(mxc).then((b) => { url = URL.createObjectURL(new Blob([b], { type })); v.src = url; }, () => toast('영상을 불러오지 못했어요.', 'err'));
  openModal(h('div', { class: 'pv' }, v), { label: '영상', onClose: () => { v.pause(); if (url) URL.revokeObjectURL(url); } });
}
