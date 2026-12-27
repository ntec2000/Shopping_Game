/**
 * 글 안의 영상: 파일 이름 대신 영상이 바로 보인다. 가까이 오면 받아 두고, 화면에 들어오면 소리 없이 재생, 벗어나면 멈춘다.
 * 한 번에 하나만 재생한다. 데이터 절약·움직임 줄이기를 켠 기기는 저절로 받거나 틀지 않고, 누르면 그때 받는다. 누르면 소리와 함께 크게 본다.
 * 자리는 처음부터 16:9로 잡아 둔다(세로 영상은 양옆이 비고, 화면을 다 차지하지 않는다).
 */
import { h } from './dom.ts';
import type { MatrixClient } from '../talk/matrix.ts';

let playing: HTMLVideoElement | null = null;
const cache = new Map<string, Promise<string>>(); // 같은 영상은 한 번만 받는다. 많아지면 오래된 것부터 놓는다
const blobUrl = (c: MatrixClient, mxc: string) => {
  let p = cache.get(mxc);
  if (!p) { p = c.media(mxc).then((b) => URL.createObjectURL(b)); p.catch(() => cache.delete(mxc)); cache.set(mxc, p); }
  if (cache.size > 8) { const [old, op] = cache.entries().next().value!; cache.delete(old); void op.then((u) => URL.revokeObjectURL(u), () => {}); }
  return p;
};
const lite = () => { try { return (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true || matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return true; } };

export function inlineVideo(c: MatrixClient, f: { url: string; type: string }, open: () => void): HTMLElement {
  const v = h('video', { class: 'iv__v', muted: true, playsinline: true, loop: true, preload: 'none', 'aria-hidden': 'true' }) as HTMLVideoElement;
  v.muted = true; // 속성만으로는 자동 재생이 막히는 브라우저가 있다
  const box = h('button', { type: 'button', class: 'iv', 'aria-label': '영상 크게 보기 (소리 켜짐)', onclick: open }, v, h('span', { class: 'iv__play', 'aria-hidden': 'true' }, '▶'));
  if (typeof IntersectionObserver !== 'function') return box;
  const load = () => blobUrl(c, f.url).then((u) => { if (!v.src) v.src = u; }, () => {});
  if (lite()) return box; // 누르면 크게 보기에서 받는다
  const near = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { near.disconnect(); void load(); } }, { rootMargin: '400px 0px' });
  const seen = new IntersectionObserver((es) => {
    for (const e of es) {
      if (!box.isConnected) { seen.disconnect(); return; }
      if (e.intersectionRatio >= 0.6) { void load().then(() => { if (playing && playing !== v) playing.pause(); playing = v; box.classList.add('is-on'); void v.play().catch(() => box.classList.remove('is-on')); }); }
      else if (!v.paused) { v.pause(); box.classList.remove('is-on'); if (playing === v) playing = null; }
    }
  }, { threshold: [0, 0.6] });
  near.observe(box); seen.observe(box);
  return box;
}
