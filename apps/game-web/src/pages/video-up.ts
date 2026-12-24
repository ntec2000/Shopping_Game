/** 영상 올리기: ① 촬영/갤러리 → ② 구간·자막·음악·색·표지(video-edit.ts) → ③ 한마디·올릴 곳 → 올리기(진행률·취소)
 *  표지와 구간 자르기는 모두 기기 안에서(canvas·MediaRecorder). 서버로 영상을 보내 고치지 않는다 */
import { h, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import type { MatrixClient } from '../talk/matrix.ts';

export const MAX_SEC = 60;
export interface Picked { file: Blob; name: string; type: string; cover: Blob; seconds: number }
export const TYPES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];

/** 영상을 고르고 다듬는 전체 화면. 다 고르면 next(picked, close) */
export function pickVideo(next: (p: Picked, body: HTMLElement, close: () => void) => void) {
  const body = h('div', { class: 'vu__body' }), title = h('h2', {}, '영상 올리기');
  const box = h('div', { class: 'vu' }, h('header', { class: 'wr__top' }, h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => close() }, '취소'), title, h('span', {})), body);
  const gone = new AbortController(), { close } = openModal(box, { label: '영상 올리기', onClose: () => gone.abort() });
  const input = (cam: boolean) => { const i = h('input', { type: 'file', accept: cam ? 'video/*' : 'video/mp4,video/webm,video/quicktime', hidden: true, ...(cam ? { capture: 'environment' } : {}) }) as HTMLInputElement; i.onchange = () => { const f = i.files?.[0]; if (f) void step2(f); }; return i; };
  const cam = input(true), gal = input(false);
  // ① 촬영 / 갤러리
  set(body, h('div', { class: 'vu__start' },
    h('button', { type: 'button', class: 'vu__tile', onclick: () => cam.click() }, h('b', {}, '촬영하기'), h('small', {}, '1분까지 찍어요')),
    h('button', { type: 'button', class: 'vu__tile', onclick: () => { void import('./video-cam.ts').then((x) => x.openCamera(TYPES, MAX_SEC, (f, s) => void step2(f, s))).catch((e: Error) => toast(e.message, 'err')); } }, h('b', {}, '꾸며서 찍기'), h('small', {}, '얼굴 보정, 배경, 내 아바타')),
    h('button', { type: 'button', class: 'vu__tile', onclick: () => gal.click() }, h('b', {}, '갤러리에서 고르기'), h('small', {}, '길면 1분 구간을 골라요')), cam, gal),
    h('p', { class: 'bd-note' }, '내가 찍은 영상만 올려 주세요. MP4, WEBM, MOV를 쓸 수 있고, 1분이 넘으면 쓸 1분을 골라요. 큰 영상은 용량을 줄여 올려요.'));

  async function step2(f: File, known = 0) { // 앱에서 찍은 영상은 파일에 길이가 없어 따로 받는다
    try { const x = await import('./video-edit.ts'); if (gone.signal.aborted) return; title.textContent = tr('영상 꾸미기'); await x.editVideo(body, f, known, MAX_SEC, (p) => next(p, body, close), gone.signal); }
    catch (e) { toast((e as Error).message, 'err'); }
  }
}

/** ③ 한마디·올릴 곳을 받은 뒤: 표지와 영상을 올리고(진행률·취소) 글 내용을 돌려준다 */
export async function sendVideo(c: MatrixClient, p: Picked, body: HTMLElement): Promise<{ url: string; thumb: string }> {
  const ac = new AbortController(), bar = h('progress', { max: 1, value: 0 }) as HTMLProgressElement, pct = h('b', { class: 'num' }, '0%');
  set(body, h('div', { class: 'vu__wait', role: 'status' }, h('p', {}, '영상을 올리는 중이에요 ', pct), bar, h('button', { type: 'button', class: 'btn btn--ghost btn--block', onclick: () => ac.abort() }, '올리기 취소')));
  const thumb = await c.upload(p.cover, 'cover.jpg');
  const url = await c.uploadProgress(new Blob([p.file], { type: 'application/octet-stream' }), p.name, (k) => { bar.value = k; pct.textContent = `${Math.round(k * 100)}%`; }, ac.signal);
  return { url, thumb };
}
