/** 스토리·글 영상: 검은 전체 화면. 세로 영상은 꽉 차게, 소리 켜기, 닫기, 좋아요·댓글(글로 가기), 옆이나 위아래로 넘기기 */
import { h, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { playLoud, startMuted } from '../ui/loud.ts';
import type { MatrixClient } from './matrix.ts';

export interface Clip { url: string; type: string; post?: string }

export function playVideos(c: MatrixClient, clips: readonly Clip[], start = 0, toPost?: (id: string) => void) {
  if (!clips.length) return;
  let at = Math.max(0, Math.min(start, clips.length - 1)), url = '', n = 0;
  const v = h('video', { class: 'vv__v', playsinline: true, loop: true, 'aria-label': '영상' }) as HTMLVideoElement; let quiet = startMuted(); // 회원이 고른 소리 상태
  const sound = h('button', { class: 'vv__b', type: 'button', 'aria-pressed': 'false' }, '소리 켜기');
  const paint = (off: boolean) => { sound.setAttribute('aria-pressed', String(!off)); sound.textContent = tr(off ? '소리 켜기' : '소리 끄기'); };
  const count = h('span', { class: 'vv__n', 'aria-live': 'polite' });
  const talk = h('button', { class: 'vv__b', type: 'button' }, '좋아요·댓글');
  const show = (i: number) => {
    at = (i + clips.length) % clips.length; const my = ++n, x = clips[at]!;
    count.textContent = clips.length > 1 ? `${at + 1} / ${clips.length}` : ''; talk.hidden = !(toPost && x.post);
    if (url) { URL.revokeObjectURL(url); url = ''; } v.removeAttribute('src'); v.classList.remove('is-tall');
    void c.media(x.url).then((b) => { if (my !== n) return; url = URL.createObjectURL(new Blob([b], { type: x.type })); v.src = url; void playLoud(v, quiet).then(() => { if (my === n) paint(v.muted); }, () => {}); }, () => toast('영상을 불러오지 못했어요.', 'err'));
  };
  v.addEventListener('loadedmetadata', () => v.classList.toggle('is-tall', v.videoHeight > v.videoWidth)); // 세로 영상은 화면을 채운다
  sound.onclick = () => { quiet = v.muted = !v.muted; paint(quiet); if (!quiet) void v.play().catch(() => {}); };
  v.onclick = () => { if (v.paused) void v.play().catch(() => {}); else v.pause(); };
  const prev = h('button', { class: 'vv__side vv__side--l', type: 'button', 'aria-label': '이전 영상', hidden: clips.length < 2, onclick: () => show(at - 1) }, '‹');
  const next = h('button', { class: 'vv__side vv__side--r', type: 'button', 'aria-label': '다음 영상', hidden: clips.length < 2, onclick: () => show(at + 1) }, '›');
  const stage = h('div', { class: 'vv' }, v, prev, next, h('div', { class: 'vv__bar' }, sound, count, talk));
  let x0 = 0, y0 = 0; // 옆이나 위아래로 밀어 넘기기
  stage.addEventListener('pointerdown', (e) => { x0 = e.clientX; y0 = e.clientY; });
  stage.addEventListener('pointerup', (e) => { const dx = e.clientX - x0, dy = e.clientY - y0; if (clips.length < 2 || Math.max(Math.abs(dx), Math.abs(dy)) < 50) return; show((Math.abs(dx) > Math.abs(dy) ? dx : dy) < 0 ? at + 1 : at - 1); });
  const keys = (e: KeyboardEvent) => { if (e.key === 'ArrowRight' || e.key === 'ArrowDown') show(at + 1); else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') show(at - 1); };
  document.addEventListener('keydown', keys);
  const m = openModal(stage, { label: '영상', onClose: () => { document.removeEventListener('keydown', keys); v.pause(); v.removeAttribute('src'); if (url) URL.revokeObjectURL(url); } });
  m.box.closest('.mdl')?.classList.add('mdl--vv');
  talk.onclick = () => { const id = clips[at]?.post; if (id && toPost) { m.close(); toPost(id); } };
  show(at);
}
