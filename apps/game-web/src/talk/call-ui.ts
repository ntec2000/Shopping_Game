/** 통화 화면: 걸기, 받기, 통화 중 (규칙은 p2p/call.ts) */
import './call.css';
import { h, raw, set, toast, tr, withBusy } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';
import { openModal } from '../ui/modal.ts';
import { playTone } from '../ui/tones.ts';
import { icCall } from './menu-ui.ts';
import { actBtn, avatar, message } from './session.ts';
import { others, roomTitle, type MatrixClient, type Room } from './matrix.ts';
import { allowLink, beginCall, call as now, callMax } from './rtc-hub.ts';
import { safetyFaces, type Call, type EndWhy, type Seat } from './p2p/index.ts';

const icMic = icon('M12 4a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V7a3 3 0 0 0-3-3z', 'M6 11.5a6 6 0 0 0 12 0', 'M12 17.5V21'), icCam = icon('M3 7h12v10H3z', 'M15 11l6-3.5v9L15 13');
const icFlip = icon('M4 9a8 8 0 0 1 14-3l2 2', 'M20 4v4h-4', 'M20 15a8 8 0 0 1-14 3l-2-2', 'M4 20v-4h4'), icScreen = icon('M3 5h18v11H3z', 'M8 20h8', 'M12 16v4'), icHang = icon('M3 14c5-5 13-5 18 0l-2.5 2.5-3.5-1.5v-2.5c-2-.6-4-.6-6 0V15l-3.5 1.5z');
const END: Record<EndWhy, string> = { me: '통화를 끝냈어요', left: '상대가 통화를 끝냈어요', declined: '지금은 받을 수 없대요', busy: '상대가 통화 중이에요', missed: '받지 않아요', failed: '연결하지 못했어요. 인터넷을 확인하고 다시 걸어 주세요.', elsewhere: '다른 기기에서 받았어요' };

async function media(video: boolean) {
  if (!navigator.mediaDevices?.getUserMedia || !('RTCPeerConnection' in window)) throw new Error('이 브라우저에서는 통화할 수 없어요.');
  const ask = (v: boolean) => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: v && { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 } } });
  try { const s = await ask(video); return { audio: s.getAudioTracks()[0] ?? null, video: s.getVideoTracks()[0] ?? null }; }
  catch (e) {
    if (video) try { const s = await ask(false); toast('카메라를 쓸 수 없어 소리로만 연결해요.'); return { audio: s.getAudioTracks()[0] ?? null, video: null }; } catch { /* 마이크도 안 됨 */ }
    throw new Error(e instanceof DOMException && e.name === 'NotAllowedError' ? '마이크를 허용해야 통화할 수 있어요. 주소창 옆 설정에서 허용해 주세요.' : '마이크를 찾지 못했어요.');
  }
}
const drop = (m: { audio: MediaStreamTrack | null; video: MediaStreamTrack | null }) => { m.audio?.stop(); m.video?.stop(); };
/** 대화방에서 전화 걸기. 사람이 많으면 부를 사람을 고른다 */
export async function startCall(c: MatrixClient, r: Room, video: boolean) {
  if (now) throw new Error('이미 통화하고 있어요.');
  const all = others(r, c.session.userId).filter((u) => r.members[u]?.membership === 'join'), max = callMax(video) - 1;
  if (!all.length) throw new Error('아직 대화방에 들어온 상대가 없어요.');
  const go = async (people: string[]) => { if (!await allowLink(c)) return; const m = await media(video); if (now) { drop(m); return; } showCall(c, beginCall(c, r.id, people, video, m)); };
  if (all.length === 1) { await go(all); return; }
  const picked = new Set(all.length <= max ? all : []);
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, video ? '영상 통화에 부를 사람' : '음성 통화에 부를 사람'), h('p', {}, `${max}명까지 부를 수 있어요.`),
    h('ul', { class: 'talk-list talk-people' }, ...all.slice(0, 200).map((u) => {
      const p = r.members[u]!, box = h('input', { type: 'checkbox', checked: picked.has(u) });
      box.onchange = () => { if (!box.checked) picked.delete(u); else if (picked.size >= max) { box.checked = false; toast(`${max}명까지 부를 수 있어요.`); } else picked.add(u); };
      return h('li', {}, h('label', { class: 'talk-row' }, box, avatar(p.name, p.avatar, u), h('span', { class: 'talk-row__t' }, h('b', {}, raw(p.name)))));
    })), actBtn('전화 걸기', 'btn--block', async () => { if (!picked.size) throw new Error('부를 사람을 골라 주세요.'); m.close(); await go([...picked]); })), { label: '부를 사람' });
}
/** 걸려 온 전화 */
export function showIncoming(c: MatrixClient, call: Call, from: string) {
  if (call.state !== 'ringing') return;
  const r = c.rooms.get(call.room)!, p = r.members[from], stop = playTone('ring', { buzz: true }), title = tr(call.video ? '영상 통화' : '음성 통화');
  let note: Notification | null = null;
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    try { note = new Notification('까까바톡', { body: tr('전화가 왔어요'), tag: 'call', icon: './kkakkaba-symbol.svg' }); note.onclick = () => { window.focus(); note?.close(); }; }
    catch { void navigator.serviceWorker?.getRegistration().then((g) => g?.showNotification('까까바톡', { body: tr('전화가 왔어요'), tag: 'call' })); } // 안드로이드 크롬
  }
  const yes = h('button', { class: 'call-yes', type: 'button', 'aria-label': '전화 받기' }, icCall()), no = h('button', { class: 'call-no', type: 'button', 'aria-label': '거절하기' }, icHang());
  const el = h('div', { class: 'call call--in', role: 'alertdialog', 'aria-label': title }, h('div', { class: 'call-face' }, avatar(p?.name ?? from, p?.avatar, from)), h('h2', {}, raw(p?.name ?? from)), h('p', {}, r.title ? raw(`${roomTitle(r, c.session.userId)} · `) : null, title), h('div', { class: 'call-bar' }, no, yes));
  const quiet = () => { stop(); note?.close(); el.remove(); call.onChange = () => {}; };
  call.onChange = () => { if (call.state !== 'ended') return; quiet(); if (call.why === 'missed') toast(`${tr(call.video ? '부재중 영상 통화' : '부재중 음성 통화')} · ${p?.name ?? from}`); };
  no.onclick = () => call.decline();
  yes.onclick = () => void withBusy(yes, async () => {
    stop();
    try {
      if (!await allowLink(c)) { call.decline(); return; }
      const m = await media(call.video); if (call.state !== 'ringing') { drop(m); return; }
      quiet(); call.accept(m); showCall(c, call);
    } catch (e) { toast(message(e), 'err'); call.decline(); }
  });
  document.body.append(el); yes.focus();
}
/** 통화 중 화면. 작게 줄이면 위쪽 한 줄만 남아 다른 화면을 쓸 수 있다 */
function showCall(c: MatrixClient, call: Call) {
  const r = c.rooms.get(call.room)!, name = (u: string) => r.members[u]?.name ?? u, stop = call.out ? playTone('wave', { volume: .3 }) : () => {};
  const tiles = h('div', { class: 'call-tiles' }), info = h('p', { class: 'call-info', role: 'status' }), faces = h('p', { class: 'call-faces' }), mine = h('video', { class: 'call-me', autoplay: true, playsinline: true, 'aria-label': '내 화면' }); mine.muted = true;
  const ctl = (ic: () => SVGElement, label: string, fn: () => Promise<unknown> | void) => {
    const b = h('button', { type: 'button', 'aria-label': label }, ic());
    b.onclick = () => void withBusy(b, async () => { try { await fn(); } catch (e) { if (!(e instanceof DOMException && e.name === 'NotAllowedError')) toast(message(e), 'err'); } }); return b;
  };
  let facing: 'user' | 'environment' = 'user', sharing = false, small = false;
  const mic = ctl(icMic, '마이크', () => call.setMic(!call.mic));
  const camera = async () => { const t = (await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 960 }, height: { ideal: 720 } } })).getVideoTracks()[0]!; if (call.ended) { t.stop(); return; } await call.setVideo(t); };
  const cam = ctl(icCam, '카메라', async () => { const on = !!call.cam && !sharing; sharing = false; if (on) await call.setVideo(null); else await camera(); });
  const flip = ctl(icFlip, '앞뒤 카메라 바꾸기', async () => { facing = facing === 'user' ? 'environment' : 'user'; await call.setVideo(null); await camera(); });
  const screen = ctl(icScreen, '화면 함께 보기', async () => {
    if (sharing) { sharing = false; await call.setVideo(null); return; }
    const t = (await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 } })).getVideoTracks()[0]!; if (call.ended) { t.stop(); return; }
    sharing = true; t.onended = () => { if (sharing && call.cam === t) { sharing = false; void call.setVideo(null); } }; await call.setVideo(t);
  });
  screen.hidden = !('getDisplayMedia' in navigator.mediaDevices);
  const again = actBtn('다시 부르기', 'btn--ghost', async () => call.ring()), hang = ctl(icHang, '통화 끝내기', () => call.hangup()); hang.className = 'call-no';
  const shrink = h('button', { class: 'call-min', type: 'button', 'aria-label': '작게 보기' }, '︿');
  const el = h('section', { class: 'call', 'aria-label': tr(call.video ? '영상 통화' : '음성 통화') }, h('header', {}, shrink, h('div', {}, h('b', {}, raw(roomTitle(r, c.session.userId))), info), faces), tiles, mine, h('div', { class: 'call-bar' }, again, mic, cam, flip, screen, hang));
  const bar = h('button', { class: 'call-mini', type: 'button', hidden: true }), size = (s: boolean) => { small = s; el.hidden = s; bar.hidden = !s; tick(); (s ? bar : hang).focus(); };
  shrink.onclick = () => size(true); bar.onclick = () => size(false);
  const made = new Map<string, { el: HTMLElement; note: HTMLElement; video?: HTMLVideoElement }>();
  const tile = (s: Seat) => {
    let t = made.get(s.dev);
    if (!t) { const video = h('video', { autoplay: true, playsinline: true }), note = h('small'); video.srcObject = s.stream; t = { video, note, el: h('figure', {}, avatar(name(s.user), r.members[s.user]?.avatar, s.user), video, h('figcaption', {}, raw(name(s.user)), note)) }; made.set(s.dev, t); }
    if (t.video!.paused && s.stream.getTracks().length) void t.video!.play().catch(() => {});
    t.el.classList.toggle('has-video', s.cam); t.note.textContent = s.state === 'disconnected' ? ` ${tr('연결이 불안정해요')}` : s.state !== 'connected' ? ` ${tr('연결 중')}` : s.mic ? '' : ` ${tr('마이크 꺼짐')}`; return t.el;
  };
  const empty = (u: string) => {
    let t = made.get(u); if (!t) { const note = h('small'); t = { note, el: h('figure', { class: 'is-away' }, avatar(name(u), r.members[u]?.avatar, u), h('figcaption', {}, raw(name(u)), note)) }; made.set(u, t); }
    const said = call.said.get(u); t.note.textContent = ` ${tr(said === 'busy' ? '통화 중' : said === 'declined' ? '지금은 못 받아요' : call.out ? '부르는 중' : '아직 안 들어왔어요')}`; return t.el;
  };
  const tick = () => {
    const s = Math.max(0, Math.floor((Date.now() - call.startedAt) / 1000)), on = [...call.seats.values()].some((x) => x.state === 'connected'), t = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    info.textContent = call.state === 'calling' ? tr('부르는 중') : on ? t : tr('연결 중'); if (small) bar.textContent = `${tr('통화 중')} ${on ? t : ''}`;
  };
  const wake = navigator.wakeLock?.request('screen').catch(() => null), timer = setInterval(tick, 1000);
  const draw = () => {
    if (call.ended) { clearInterval(timer); stop(); el.remove(); bar.remove(); void wake?.then((w) => w?.release()); toast(END[call.why || 'me']); return; }
    if (call.state === 'talking') stop();
    const seats = [...call.seats.values()], here = new Set(seats.map((s) => s.user)), away = call.people.filter((u) => !here.has(u));
    const next = [...seats.map(tile), ...away.map(empty)];
    if (next.length !== tiles.children.length || next.some((n, i) => tiles.children[i] !== n)) set(tiles, ...next);
    tiles.dataset.n = String(Math.min(4, next.length)); again.hidden = !call.out || !away.length || (call.state !== 'talking' && !call.said.size);
    mic.setAttribute('aria-pressed', String(call.mic)); cam.setAttribute('aria-pressed', String(!!call.cam && !sharing)); screen.setAttribute('aria-pressed', String(sharing)); flip.hidden = !call.cam || sharing;
    const v = call.cam; mine.hidden = !v; if (v && (mine.srcObject as MediaStream | null)?.getVideoTracks()[0] !== v) mine.srcObject = new MediaStream([v]); mine.classList.toggle('is-flip', !sharing && facing === 'user');
    if (seats.length === 1 && call.people.length === 1 && seats[0]!.state === 'connected' && !faces.textContent) void safetyFaces(seats[0]!.pc).then((x) => { faces.textContent = x; faces.title = tr('두 사람 화면의 그림이 같으면 안전한 통화예요'); });
    tick();
  };
  call.onChange = draw; document.body.append(el, bar); draw(); hang.focus();
}
