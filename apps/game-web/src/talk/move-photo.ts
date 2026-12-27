/** 움직이는 프로필: 고른 영상에서 5초를 잘라 작고 소리 없는 영상으로 만든다. 움직이는 그림(GIF)은 그대로 쓴다. 목록에는 첫 장면이 사진으로 보인다 */
import { h, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import type { MatrixClient } from './matrix.ts';
import { actBtn, dataUrl, message } from './session.ts';

const LEN = 5, SIDE = 480, GIF_MAX = 4_000_000;
const KINDS = ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
export interface Moving { photo: Blob; clip: Blob }
const still = (el: CanvasImageSource, w: number, hgt: number) => { const c = document.createElement('canvas'), s = Math.min(w, hgt); c.width = c.height = SIDE; c.getContext('2d')!.drawImage(el, (w - s) / 2, (hgt - s) / 2, s, s, 0, 0, SIDE, SIDE); return c; };
const jpeg = (c: HTMLCanvasElement) => new Promise<Blob>((ok, bad) => c.toBlob((b) => b ? ok(b) : bad(new Error('사진을 만들지 못했어요.')), 'image/jpeg', .88));

export function pickMoving(done: (x: Moving) => void) {
  const f = h('input', { type: 'file', accept: 'video/*,image/gif' });
  f.onchange = () => { const x = f.files?.[0]; if (x) void (x.type === 'image/gif' ? gif(x).then(done) : trim(x, done)).catch((e) => toast(message(e), 'err')); }; f.click();
}
async function gif(file: File): Promise<Moving> {
  if (file.size > GIF_MAX) throw new Error('움직이는 그림은 4MB까지 쓸 수 있어요.');
  const img = await createImageBitmap(file); return { photo: await jpeg(still(img, img.width, img.height)), clip: file };
}
async function trim(file: File, done: (x: Moving) => void) {
  const url = URL.createObjectURL(file), v = h('video', { class: 'mv-see', src: url, muted: true, playsinline: true }); v.muted = true;
  await new Promise<void>((ok, bad) => { v.onloadeddata = () => ok(); v.onerror = () => bad(new Error('이 휴대폰에서 열 수 없는 영상이에요. 다른 영상을 골라 주세요.')); });
  const dur = Number.isFinite(v.duration) ? v.duration : LEN, at = h('input', { type: 'range', min: 0, max: Math.max(0, dur - LEN).toFixed(1), step: .1, value: 0, 'aria-label': '시작할 곳' }), state = h('p', { class: 'muted', role: 'status' }, '앞뒤로 움직여 시작할 곳을 골라 주세요. 5초가 들어가요.');
  let busy = false, closed = false; at.oninput = () => { if (!busy) v.currentTime = Number(at.value); };
  const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '움직이는 프로필'), v, dur > LEN ? at : null, state, h('p', { class: 'muted' }, '소리는 빼고 저장해요. 친구 목록에는 첫 장면이 사진으로 보이고, 프로필을 열면 움직여요.'),
    actBtn('이 부분으로 정하기', 'btn--block', async () => {
      const type = KINDS.find((k) => 'MediaRecorder' in window && MediaRecorder.isTypeSupported(k)); if (!type || !HTMLCanvasElement.prototype.captureStream) throw new Error('이 브라우저에서는 영상을 자를 수 없어요. 크롬이나 사파리에서 해 주세요.');
      busy = true; at.disabled = true; state.textContent = tr('5초 영상을 만들고 있어요.');
      try {
        const from = Number(at.value); if (Math.abs(v.currentTime - from) > .05) await new Promise<void>((ok) => { v.onseeked = () => ok(); v.currentTime = from; });
        const c = still(v, v.videoWidth, v.videoHeight), g = c.getContext('2d')!, photo = await jpeg(c), s = Math.min(v.videoWidth, v.videoHeight), parts: Blob[] = [], stream = c.captureStream(24), rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 900_000 });
        rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); }; const over = new Promise<void>((ok) => { rec.onstop = () => ok(); });
        const draw = setInterval(() => g.drawImage(v, (v.videoWidth - s) / 2, (v.videoHeight - s) / 2, s, s, 0, 0, SIDE, SIDE), 40);
        rec.start(); await v.play(); await new Promise<void>((ok) => { const t = setTimeout(ok, LEN * 1000); v.onended = () => { clearTimeout(t); ok(); }; }); v.pause(); rec.stop(); await over; clearInterval(draw); stream.getTracks().forEach((t) => t.stop());
        const clip = new Blob(parts, { type: type.split(';')[0] }); if (closed) return; if (clip.size < 1000) throw new Error('영상을 만들지 못했어요. 다른 영상을 골라 주세요.');
        done({ photo, clip }); m.close();
      } finally { busy = false; at.disabled = false; state.textContent = ''; }
    })), { label: '움직이는 프로필', onClose: () => { closed = true; v.pause(); URL.revokeObjectURL(url); } });
}
/** 프로필을 열면 사진 자리에서 움직인다. 움직임을 줄인 기기에서는 사진 그대로 */
export async function playMoving(c: MatrixClient, mxc: string, host: HTMLElement): Promise<() => void> {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const b = await c.media(mxc); if (b.size > 8_000_000) return () => {};
  if (/^image\/gif\b/.test(b.type)) { if (host.isConnected) host.replaceChildren(h('img', { src: await dataUrl(b), alt: '' })); return () => {}; }
  if (!/^video\/(mp4|webm)\b/.test(b.type)) return () => {};
  const url = URL.createObjectURL(b), v = h('video', { src: url, playsinline: true, loop: true }); v.muted = true; v.oncanplay = () => { if (host.isConnected && !v.isConnected) { host.replaceChildren(v); void v.play().catch(() => {}); } }; v.load();
  return () => { v.pause(); URL.revokeObjectURL(url); };
}
