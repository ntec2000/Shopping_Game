/** 글에 영상 하나 붙이기: 1분까지. 긴 영상은 쓸 1분을 고르고, 올리기 전에 이 자리에서 미리 본다. 서버에는 글을 올릴 때 보낸다 */
import { h, set } from '../ui/dom.ts';
import type { MatrixClient } from '../talk/matrix.ts';
import type { ClubFile } from '../talk/app/club3.ts';
import { icon } from '../ui/icons.ts';
import { pickVideo, sendVideo, type Picked } from './video-up.ts';

export function clipSlot(c: MatrixClient) {
  let now: Picked | null = null, url = '', sent: ClubFile | null = null;
  const el = h('div', { class: 'pc-clip' }), wait = h('div', {});
  const put = (p: Picked | null) => {
    if (url) URL.revokeObjectURL(url); url = p ? URL.createObjectURL(p.file) : ''; now = p; sent = null;
    if (!p) { set(el, h('button', { type: 'button', class: 'btn btn--line', onclick: pick }, icon('M4 6h11v12H4z', 'M15 10l5-3v10l-5-3')(), '영상 넣기 (1분까지)')); return; }
    set(el, h('video', { src: url, controls: true, playsinline: true, preload: 'metadata', 'aria-label': '올릴 영상 미리 보기' }), wait, h('div', { class: 'pc-clip__b' }, h('button', { type: 'button', class: 'btn btn--line', onclick: pick }, '영상 바꾸기'), h('button', { type: 'button', class: 'btn btn--line', onclick: () => put(null) }, '영상 빼기')));
  };
  const pick = () => pickVideo((p, _body, close) => { put(p); close(); setTimeout(() => el.scrollIntoView({ block: 'center' }), 250); });
  put(null);
  return {
    el, pick, has: () => !!now,
    /** 글과 함께 올릴 영상. 글 올리기에 실패해 다시 눌러도 영상은 한 번만 보낸다 */
    async send(): Promise<ClubFile[]> {
      if (!now) return []; const p = now;
      if (!sent) try { const { url: at, thumb } = await sendVideo(c, p, wait); sent = { url: at, thumb, name: p.name.slice(0, 120), size: p.file.size, type: p.type }; } finally { set(wait); }
      return [sent];
    },
  };
}
