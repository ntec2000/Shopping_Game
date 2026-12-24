/** 영상 올리기: ① 촬영/갤러리 → ② 큰 미리 보기·1분 구간·표지 장면 → ③ 한마디·올릴 곳 → 올리기(진행률·취소)
 *  표지와 구간 자르기는 모두 기기 안에서(canvas·MediaRecorder). 서버로 영상을 보내 고치지 않는다 */
import { mediaName } from '../talk/media-name.ts';
import { h, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { frameAt } from '../talk/video-cover.ts';
import type { MatrixClient } from '../talk/matrix.ts';

export const MAX_SEC = 60;
export interface Picked { file: Blob; name: string; type: string; cover: Blob; seconds: number }
const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
export const TYPES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];

/** start초부터 len초를 다시 녹화해 자른다(실제 시간만큼 걸린다). 못 하는 브라우저는 null */
async function cut(src: string, start: number, len: number, on: (k: number) => void, signal: AbortSignal): Promise<Blob | null> {
  const v = document.createElement('video') as HTMLVideoElement & { captureStream?: () => MediaStream };
  const type = typeof MediaRecorder === 'undefined' ? '' : ['video/mp4;codecs=avc1.64003E,mp4a.40.2', ...TYPES].find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
  if (!type || !v.captureStream) return null;
  v.src = src; v.playsInline = true; v.muted = true; v.preload = 'auto'; // 음소거여도 크롬은 소리 트랙을 함께 담는다
  await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = no; });
  v.currentTime = start; await new Promise((ok) => { v.onseeked = ok; });
  const rec = new MediaRecorder(v.captureStream(), { mimeType: type, videoBitsPerSecond: 2_000_000, audioBitsPerSecond: 96_000 /* 1분에 16MB쯤: 20MB를 넘지 않게 */ }), parts: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  const done = new Promise<void>((ok) => { rec.onstop = () => ok(); rec.onerror = () => { clearInterval(tick); v.pause(); parts.length = 0; ok(); }; });
  const tick = setInterval(() => { on(Math.min(1, (v.currentTime - start) / len)); if (v.currentTime - start >= len || v.ended) stop(); }, 200);
  const stop = () => { clearInterval(tick); if (rec.state !== 'inactive') rec.stop(); v.pause(); };
  signal.addEventListener('abort', stop, { once: true });
  rec.start(1000); try { await v.play(); } catch { stop(); return null; } await done;
  if (signal.aborted) throw new DOMException('취소했어요.', 'AbortError');
  return !parts.length ? null : new Blob(parts, { type: type.split(';')[0] });
}

/** 영상을 고르고 다듬는 전체 화면. 다 고르면 next(picked, close) */
export function pickVideo(next: (p: Picked, body: HTMLElement, close: () => void) => void) {
  const body = h('div', { class: 'vu__body' }), title = h('h2', {}, '영상 올리기');
  const box = h('div', { class: 'vu' }, h('header', { class: 'wr__top' }, h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => close() }, '취소'), title, h('span', {})), body);
  const { close } = openModal(box, { label: '영상 올리기' });
  const input = (cam: boolean) => { const i = h('input', { type: 'file', accept: cam ? 'video/*' : 'video/mp4,video/webm,video/quicktime', hidden: true, ...(cam ? { capture: 'environment' } : {}) }) as HTMLInputElement; i.onchange = () => { const f = i.files?.[0]; if (f) void step2(f); }; return i; };
  const cam = input(true), gal = input(false);
  // ① 촬영 / 갤러리
  set(body, h('div', { class: 'vu__start' },
    h('button', { type: 'button', class: 'vu__tile', onclick: () => cam.click() }, h('b', {}, '촬영하기'), h('small', {}, '1분까지 찍어요')),
    h('button', { type: 'button', class: 'vu__tile', onclick: () => { void import('./video-cam.ts').then((x) => x.openCamera(TYPES, MAX_SEC, (f, s) => void step2(f, s))).catch((e: Error) => toast(e.message, 'err')); } }, h('b', {}, '꾸며서 찍기'), h('small', {}, '얼굴 보정, 배경, 내 아바타')),
    h('button', { type: 'button', class: 'vu__tile', onclick: () => gal.click() }, h('b', {}, '갤러리에서 고르기'), h('small', {}, '길면 1분 구간을 골라요')), cam, gal),
    h('p', { class: 'bd-note' }, '내가 찍은 영상만 올려 주세요. MP4, WEBM, MOV를 쓸 수 있고, 1분이 넘으면 쓸 1분을 골라요. 큰 영상은 용량을 줄여 올려요.'));

  async function step2(f: File, known = 0) { // 앱에서 찍은 영상은 파일에 길이가 없어 따로 받는다
    const src = URL.createObjectURL(f), v = h('video', { class: 'vu__see', src, playsinline: true, muted: true, preload: 'auto' }) as HTMLVideoElement; v.muted = true;
    await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = () => no(new Error('이 영상은 열 수 없어요. MP4나 WEBM을 골라 주세요.')); }).catch((e: Error) => { toast(e.message, 'err'); throw e; });
    const dur = Number.isFinite(v.duration) ? v.duration || 0 : known, long = dur > MAX_SEC + 0.5, big = f.size > 20_000_000; let start = 0, at = Math.min(1, dur / 3), photo: Blob | null = null;
    const show = (t: number) => { v.currentTime = Math.max(0, Math.min(dur - 0.05, t)); };
    const scene = h('input', { type: 'range', min: 0, max: Math.max(0.1, long ? MAX_SEC : dur), step: 0.1, value: at, 'aria-label': '표지 장면' }) as HTMLInputElement;
    const label = h('small', { class: 'num' }), paint = () => { label.textContent = tr(`표지 ${mmss(start + at)}`); };
    scene.oninput = () => { at = Number(scene.value); photo = null; show(start + at); paint(); };
    const nudge = (d: number) => h('button', { type: 'button', class: 'btn btn--ghost btn--sm', 'aria-label': d < 0 ? '한 장면 앞' : '한 장면 뒤', onclick: () => { scene.value = String(Math.max(0, Math.min(Number(scene.max), at + d))); scene.dispatchEvent(new Event('input')); } }, d < 0 ? '◀' : '▶');
    const pic = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true }) as HTMLInputElement; pic.onchange = () => { photo = pic.files?.[0] ?? null; if (photo) label.textContent = tr('고른 사진을 표지로 써요'); };
    const range = long ? h('input', { type: 'range', min: 0, max: Math.floor(dur - MAX_SEC), step: 1, value: 0, 'aria-label': '올릴 1분 구간' }) as HTMLInputElement : null, span = h('p', { class: 'bd-note num' });
    const paintSpan = () => { span.textContent = tr(`올릴 구간 ${mmss(start)} ~ ${mmss(start + MAX_SEC)} (전체 ${mmss(dur)})`); };
    if (range) { range.oninput = () => { start = Number(range.value); show(start + at); paintSpan(); paint(); }; paintSpan(); }
    show(at); paint();
    const go = h('button', { type: 'button', class: 'btn btn--primary btn--block btn--lg' }, '다음');
    go.onclick = async () => {
      go.disabled = true;
      try {
        let file: Blob = f, seconds = Math.min(dur, MAX_SEC);
        if (long || big) {
          const ac = new AbortController(), bar = h('progress', { max: 1, value: 0 }) as HTMLProgressElement, stop = h('button', { type: 'button', class: 'btn btn--ghost btn--block', onclick: () => ac.abort() }, '자르기 취소');
          set(body, h('div', { class: 'vu__wait' }, h('b', {}, long ? '1분 구간을 자르는 중이에요' : '영상 용량을 줄이는 중이에요'), bar, h('p', { class: 'bd-note' }, '고른 구간만큼 시간이 걸려요. 화면을 켜 두세요.'), stop));
          const out = await cut(src, start, seconds, (k) => { bar.value = k; }, ac.signal);
          if (!out) throw new Error('이 브라우저에서는 영상을 자를 수 없어요. 1분 이하 영상을 골라 주세요.');
          file = out;
        }
        if (file.size > 20_000_000) throw new Error('영상은 20MB까지예요. 더 짧게 골라 주세요.');
        const cover = photo ?? await frameAt(f, start + at);
        const type = file === f ? f.type : file.type; next({ file, name: mediaName(type), type, cover, seconds }, body, close); // 원래 이름은 쓰지 않는다
      } catch (e) { if ((e as Error).name !== 'AbortError') toast((e as Error).message, 'err'); go.disabled = false; void step2(f, known); }
    };
    // ② 큰 미리 보기 · 구간 · 표지
    title.textContent = tr('표지와 구간 고르기');
    set(body, v, ...(range ? [h('label', { class: 'vu__row' }, h('span', {}, '1분 구간'), range), span] : []),
      h('div', { class: 'vu__row' }, nudge(-0.1), scene, nudge(0.1)), h('div', { class: 'vu__row' }, label, h('button', { type: 'button', class: 'link', onclick: () => pic.click() }, '사진을 표지로'), pic), go);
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
