/** 하루 조각: 단톡에서 3초 영상을 찍어 올리고, 그날 조각을 시간대별로 모아 한 편으로 본다.
 *  보내는 길은 보통 영상과 같다(비밀 대화방이면 영상도 잠가서 올린다). 찍는 동안은 빨간 '찍는 중' 표시가 늘 보인다 */
import { mediaGate } from '../ui/media-gate.ts';
import { acts, h, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { saveFile } from '../ui/app-shell.ts';
import { txnId } from './session.ts';
import type { MatrixClient } from './matrix.ts';
import { CLIP, CLIP_SEC, clipDay, dayParts, quietHour } from './app/day-clip.ts';
import { TYPES } from '../pages/video-up.ts';

const TIME = 'kkb-dayclip-time', wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const recType = () => (typeof MediaRecorder === 'undefined' ? '' : TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? '');
const times = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(TIME) ?? '{}') as Record<string, string>; } catch { return {}; } };

/** shortcut: 앱이 열려 있을 때만, 정한 시각이 지나면 하루 한 번 알려 준다(밤에는 안 함). 푸시 서버가 생기면 서버가 보낸다 */
export function checkDayClips(c: MatrixClient) {
  {
    const now = new Date(Date.now() + 9 * 3600_000), hm = now.toISOString().slice(11, 16), day = clipDay(Date.now());
    for (const [room, at] of Object.entries(times())) {
      const key = `kkb-dayclip-told-${room}`; if (localStorage.getItem(key) === day || hm < at || quietHour(hm)) continue;
      const r = c.rooms.get(room); if (!r) continue; localStorage.setItem(key, day);
      toast(tr('{0}: 오늘 조각을 찍을 시간이에요').replace('{0}', r.title));
    }
  }
}

export function openDayClip(c: MatrixClient, roomId: string) {
  const body = h('div', { class: 'dc' }), gate = mediaGate(); let cleanup = () => {};
  const count = () => dayParts(c.rooms.get(roomId)?.msgs ?? [], clipDay(Date.now())).clips.length;
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '하루 조각'), body), { label: '하루 조각', onClose: () => { gate.cancel(); cleanup(); } });
  const home = () => {
    gate.cancel(); cleanup();
    const r = c.rooms.get(roomId), { clips, parts } = dayParts(r?.msgs ?? [], clipDay(Date.now()));
    const at = h('input', { type: 'time', value: times()[roomId] ?? '', 'aria-label': tr('알림 시각') }) as HTMLInputElement;
    at.addEventListener('change', () => { const t = times(); if (!at.value) delete t[roomId]; else if (quietHour(at.value)) { toast('밤 10시부터 아침 7시까지는 알림을 보내지 않아요.', 'err'); at.value = t[roomId] ?? ''; return; } else t[roomId] = at.value; localStorage.setItem(TIME, JSON.stringify(t)); toast('저장했어요.'); });
    set(body, h('p', { class: 'muted' }, '방 사람들이 하루 동안 3초씩 찍어 올리면, 그날 조각을 모아 한 편으로 봐요. 놓쳐도 괜찮아요.'),
      h('button', { type: 'button', class: 'btn btn--block', onclick: (e: Event) => { (e.currentTarget as HTMLButtonElement).disabled = true; void shoot(); } }, '지금 조각 찍기'),
      h('h3', {}, tr('오늘 조각 {0}개').replace('{0}', String(clips.length))),
      parts.length ? h('ul', { class: 'dc-parts' }, ...parts.map(([k, v]) => h('li', {}, h('b', {}, k), ` ${v.length}`))) : h('p', { class: 'muted' }, '아직 오늘 조각이 없어요.'),
      clips.length ? h('button', { type: 'button', class: 'btn btn--line btn--block', onclick: () => void watch(clips.map((x) => x.mxc)) }, '한 편으로 보기') : null,
      h('label', { class: 'dc-time' }, tr('매일 알림 시각(앱을 열어 둔 동안)'), at));
  };
  async function shoot() {
    const type = recType(); if (!type) { toast('이 브라우저는 영상 찍기를 지원하지 않아요.', 'err'); return; }
    cleanup(); cleanup = () => {}; let got: MediaStream | null; try { got = await gate.open(() => navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 720, height: 720 }, audio: true })); } catch { home(); toast('카메라를 켜지 못했어요. 브라우저에서 카메라를 허락해 주세요.', 'err'); return; }
    if (!got) return; const s = got;
    cleanup = () => s.getTracks().forEach((t) => t.stop());
    const v = h('video', { class: 'dc-cam', playsinline: true, muted: true, autoplay: true }) as HTMLVideoElement; v.srcObject = s;
    const rec = h('p', { class: 'dc-rec', role: 'status' }, '● ', tr('찍는 중')), go = h('button', { type: 'button', class: 'btn btn--block' }, tr('{0}초 찍기').replace('{0}', String(CLIP_SEC)));
    set(body, h('div', { class: 'dc-frame' }, v, rec), acts(go, h('button', { type: 'button', class: 'btn btn--line btn--block', onclick: home }, '그만두기')));
    rec.hidden = true;
    go.addEventListener('click', async () => {
      go.disabled = true; const r = new MediaRecorder(s, { mimeType: type }), parts: Blob[] = []; r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      const done = new Promise((ok) => { r.onstop = ok; }); rec.hidden = false; r.start(); await wait(CLIP_SEC * 1000); r.stop(); await done; rec.hidden = true; cleanup(); cleanup = () => {};
      const blob = new Blob(parts, { type: type.split(';')[0] }), url = URL.createObjectURL(blob), see = h('video', { class: 'dc-cam', src: url, playsinline: true, controls: true, autoplay: true, loop: true });
      cleanup = () => URL.revokeObjectURL(url);
      const send = h('button', { type: 'button', class: 'btn btn--block' }, '방에 올리기');
      send.addEventListener('click', async () => {
        send.disabled = true; const n = count();
        try { await c.sendFile(roomId, new File([blob], `조각-${Date.now()}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`, { type: blob.type }), txnId(), { [CLIP]: { v: 1, sec: CLIP_SEC } }); toast('올렸어요.');
          for (let i = 0; i < 20 && count() <= n; i++) await wait(250); home(); }
        catch (e) { send.disabled = false; toast(e instanceof Error ? e.message : '올리지 못했어요.', 'err'); }
      });
      set(body, see, acts(send, h('button', { type: 'button', class: 'btn btn--line btn--block', onclick: () => void shoot() }, '다시 찍기')));
    });
  }
  /** 조각을 차례로 이어 틀고, 원하면 그 화면을 녹화해 한 파일로 저장한다(기기 안에서) */
  async function watch(mxcs: string[]) {
    const v = h('video', { class: 'dc-cam', playsinline: true, autoplay: true }) as HTMLVideoElement, say = h('p', { class: 'muted', role: 'status' }, '불러오는 중…');
    const keep = h('button', { type: 'button', class: 'btn btn--line btn--block' }, '한 편으로 저장');
    set(body, v, say, acts(keep, h('button', { type: 'button', class: 'btn btn--line btn--block', onclick: home }, '돌아가기')));
    const urls: string[] = []; cleanup = () => urls.forEach((u) => URL.revokeObjectURL(u));
    for (const x of mxcs) { try { urls.push(URL.createObjectURL(await c.media(x))); } catch { /* 못 받은 조각은 건너뛴다 */ } }
    if (!urls.length) { say.textContent = tr('조각을 받지 못했어요.'); return; }
    const playAll = async (each?: () => void) => { for (let i = 0; i < urls.length; i++) { say.textContent = `${i + 1} / ${urls.length}`; v.src = urls[i]!; each?.(); await v.play().catch(() => {}); await new Promise((ok) => { v.onended = ok; v.onerror = ok; }); } say.textContent = tr('다 봤어요.'); };
    keep.addEventListener('click', async () => {
      const type = recType(), cv = h('canvas', { width: 720, height: 720 }) as HTMLCanvasElement & { captureStream?: (f: number) => MediaStream };
      if (!type || !cv.captureStream) { toast('이 브라우저는 저장을 지원하지 않아요.', 'err'); return; }
      keep.disabled = true; const g = cv.getContext('2d')!, r = new MediaRecorder(cv.captureStream(30), { mimeType: type }), parts: Blob[] = []; r.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      let on = true; const paint = () => { if (!on) return; const s = Math.min(v.videoWidth, v.videoHeight); if (s) g.drawImage(v, (v.videoWidth - s) / 2, (v.videoHeight - s) / 2, s, s, 0, 0, 720, 720); requestAnimationFrame(paint); };
      const done = new Promise((ok) => { r.onstop = ok; }); r.start(); paint(); await playAll(); on = false; r.stop(); await done;
      await saveFile(`하루조각-${clipDay(Date.now())}.${type.includes('mp4') ? 'mp4' : 'webm'}`, new Blob(parts, { type: type.split(';')[0] })); keep.disabled = false;
    });
    await playAll();
  }
  home();
  return m;
}
