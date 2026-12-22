/** 영상 표지: 기기 안에서 장면 하나를 그림으로 뜬다(서버로 영상 내용을 보내 분석하지 않는다) */
import type { MatrixClient } from './matrix.ts';
import type { ClubFile } from './app/club3.ts';
import { dataUrl } from './session.ts';

/** 영상의 t초 장면을 JPEG로. 긴 변 480px */
export function frameAt(src: Blob, t: number): Promise<Blob> {
  return new Promise((ok, no) => {
    const url = URL.createObjectURL(src), v = document.createElement('video'), done = (f: () => void) => { URL.revokeObjectURL(url); v.removeAttribute('src'); f(); };
    const stop = setTimeout(() => done(() => no(new Error('표지를 만들지 못했어요.'))), 15_000);
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.onloadedmetadata = () => { v.currentTime = Math.max(0, Math.min(t, (v.duration || 1) - 0.1)); };
    v.onseeked = () => {
      const k = Math.min(1, 480 / Math.max(v.videoWidth, v.videoHeight, 1)), cv = document.createElement('canvas'); cv.width = Math.round(v.videoWidth * k) || 270; cv.height = Math.round(v.videoHeight * k) || 480;
      cv.getContext('2d')!.drawImage(v, 0, 0, cv.width, cv.height); clearTimeout(stop);
      cv.toBlob((b) => done(() => (b ? ok(b) : no(new Error('표지를 만들지 못했어요.')))), 'image/jpeg', 0.82);
    };
    v.onerror = () => { clearTimeout(stop); done(() => no(new Error('영상을 읽지 못했어요.'))); };
    v.src = url;
  });
}

const cache = new Map<string, Promise<string>>();
/** 격자에 보일 표지 주소. 올릴 때 만든 표지가 있으면 그것, 없으면(예전 영상) 기기에서 1초 장면을 뜬다 */
export function coverOf(c: MatrixClient, f: ClubFile): Promise<string> {
  let p = cache.get(f.url);
  if (!p) {
    p = f.thumb ? c.image(f.thumb).then(dataUrl) : c.media(f.url).then((b) => frameAt(new Blob([b], { type: f.type }), 1)).then((j) => URL.createObjectURL(j));
    p.catch(() => cache.delete(f.url)); cache.set(f.url, p);
  }
  return p;
}
