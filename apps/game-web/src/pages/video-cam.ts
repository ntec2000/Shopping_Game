/** 꾸며서 찍기: 얼굴 보정, 배경, 내 아바타를 켠 채로 스토리 영상을 찍는다. 영상은 올리기 전까지 이 기기에만 있다 */
import '../talk/call.css';
import '../talk/photo-beauty.css';
import { h, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { message } from '../talk/session.ts';
import type { Fx } from '../talk/video-fx.ts';
import { mirrors, videoLook } from '../talk/video-look.ts';

/** 다 찍으면 영상과 길이(초)를 넘긴다 */
export async function openCamera(types: readonly string[], max: number, done: (f: File, seconds: number) => void) {
  const type = typeof MediaRecorder === 'undefined' ? '' : types.find((t) => MediaRecorder.isTypeSupported(t)) ?? ''; if (!type) throw new Error('이 브라우저에서는 꾸며서 찍을 수 없어요. 촬영하기를 써 주세요.');
  const see = h('div', { class: 'vc__see' }, h('p', {}, '카메라를 켜고 있어요')), time = h('b', { class: 'num', role: 'timer' }, `0:00 / ${Math.floor(max / 60)}:${String(max % 60).padStart(2, '0')}`), look = h('button', { type: 'button', class: 'btn btn--ghost', disabled: true }, '꾸미기'), go = h('button', { type: 'button', class: 'btn btn--primary', disabled: true }, '찍기');
  let fx: Fx | null = null, mic: MediaStream | null = null, rec: MediaRecorder | null = null, tick = 0, began = 0, over = false;
  const shut = () => { over = true; clearInterval(tick); if (rec && rec.state !== 'inactive') { rec.onstop = null; rec.stop(); } fx?.stop(); mic?.getTracks().forEach((t) => t.stop()); };
  const m = openModal(h('div', { class: 'sheet talk-ask vc' }, h('h2', {}, '꾸며서 찍기'), see, time, h('div', { class: 'vc__row' }, look, go), h('p', { class: 'muted' }, '얼굴 보정과 아바타는 이 휴대폰 안에서만 그려요.')), { label: '꾸며서 찍기', onClose: shut });
  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).catch(() => null); if (!mic) toast('마이크를 쓸 수 없어 소리 없이 찍어요.');
    const x = await (await import('../talk/video-fx.ts')).openFx(videoLook(), { voice: mic?.getAudioTracks()[0] ?? null }); fx = x; if (over) { shut(); return; }
    const put = () => { x.canvas.className = `vl-view${mirrors(x.look) ? ' is-flip' : ''}`; set(see, x.canvas); }; put(); look.disabled = go.disabled = false;
    look.onclick = () => { void import('../talk/video-look-ui.ts').then((v) => v.openLook(x, () => { if (!over) put(); })).catch((e) => toast(message(e), 'err')); };
    go.onclick = () => {
      if (rec) { rec.stop(); return; }
      const parts: Blob[] = [], r = rec = new MediaRecorder(new MediaStream([x.track, ...(mic?.getAudioTracks() ?? [])]), { mimeType: type, videoBitsPerSecond: 2_200_000, audioBitsPerSecond: 96_000 }); // 1분에 20MB를 넘지 않게
      r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      r.onstop = () => { const s = Math.min(max, (performance.now() - began) / 1000), t = type.split(';')[0]!; m.close(); if (s < 1) { toast('너무 짧아요. 1초 넘게 찍어 주세요.'); return; } done(new File(parts, 'story', { type: t }), s); };
      r.start(1000); began = performance.now(); look.disabled = true; go.textContent = tr('다 찍었어요');
      tick = window.setInterval(() => { const s = (performance.now() - began) / 1000; time.textContent = `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')} / ${Math.floor(max / 60)}:${String(max % 60).padStart(2, '0')}`; if (s >= max && r.state !== 'inactive') r.stop(); }, 250);
    };
  } catch (e) { m.close(); throw e instanceof DOMException && e.name === 'NotAllowedError' ? new Error('카메라를 허용해야 찍을 수 있어요. 주소창 옆 설정에서 허용해 주세요.') : e; }
}
