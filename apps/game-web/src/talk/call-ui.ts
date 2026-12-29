/** 통화 화면: 걸기, 받기, 통화 중 (규칙은 p2p/call.ts) */
import './call.css';
import { acts, h, raw, set, toast, tr, withBusy } from '../ui/dom.ts';
import { icBack, icon } from '../ui/icons.ts';
import { openModal } from '../ui/modal.ts';
import { holdBack } from '../ui/back.ts';
import { playTone } from '../ui/tones.ts';
import { icCall, icMore, icSmile } from './menu-ui.ts';
import { actBtn, avatar, message } from './session.ts';
import { others, roomTitle, type MatrixClient, type Room } from './matrix.ts';
import { allowLink, beginCall, call as now, callMax, live, noRelay, p2pOnly, setP2pOnly } from './rtc-hub.ts';
import { recKind, REC_MAX, tape, type Tape } from './call-rec.ts';
import { memo } from './memo-data.ts';
import { saveFile } from '../ui/app-shell.ts';
import { isPlain, mirrors, videoLook, EMOTES, type VideoLook } from './video-look.ts';
import type { Fx } from './video-fx.ts';
import { safetyFaces, type Call, type EndWhy, type Seat } from './p2p/index.ts';

const icMic = icon('M12 4a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V7a3 3 0 0 0-3-3z', 'M6 11.5a6 6 0 0 0 12 0', 'M12 17.5V21'), icCam = icon('M3 7h12v10H3z', 'M15 11l6-3.5v9L15 13');
const icFlip = icon('M4 9a8 8 0 0 1 14-3l2 2', 'M20 4v4h-4', 'M20 15a8 8 0 0 1-14 3l-2-2', 'M4 20v-4h4'), icLook = icon('M4 20L15 9', 'M14 4l1 2.500L17.500 7.500 15 8.500 14 11l-1-2.500L10.500 7.500 13 6.500z', 'M19 12l.7 1.800 1.800.7-1.800.7L19 17l-.7-1.800-1.800-.7 1.800-.7z'), icScreen = icon('M3 5h18v11H3z', 'M8 20h8', 'M12 16v4'), icRec = icon('M12 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14z', 'M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z'), icHang = icon('M3 14c5-5 13-5 18 0l-2.5 2.5-3.5-1.5v-2.5c-2-.6-4-.6-6 0V15l-3.5 1.5z');
const END: Record<EndWhy, string> = { me: '통화를 끝냈어요', left: '상대가 통화를 끝냈어요', declined: '지금은 받을 수 없대요', busy: '상대가 통화 중이에요', missed: '받지 않아요', failed: '연결하지 못했어요. 인터넷을 확인하고 다시 걸어 주세요.', elsewhere: '다른 기기에서 받았어요' };

/** 꾸민 영상. 카메라 대신 보낼 트랙마다 하나 */
const dressed = new WeakMap<MediaStreamTrack, Fx>();
export async function dress(l: VideoLook, voice: MediaStreamTrack | null | undefined, facing: 'user' | 'environment') { const fx = await (await import('./video-fx.ts')).openFx(l, { voice, facing }); dressed.set(fx.track, fx); return fx; }

async function media(video: boolean, look = videoLook()): Promise<{ audio: MediaStreamTrack | null; video: MediaStreamTrack | null }> {
  if (video && !isPlain(look)) { // 꾸미기가 안 되면 맨얼굴을 보내지 않고 소리로만 잇는다
    const m = await media(false); try { return { ...m, video: (await dress(look, m.audio, 'user')).track }; } catch { toast('영상 꾸미기를 켜지 못해 소리로만 연결해요.', 'err'); return m; }
  }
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
  if (now || live) throw new Error('이미 통화하고 있어요.');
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
  const mask = h('button', { class: 'btn btn--ghost call-mask', type: 'button', hidden: !call.video }, '얼굴 대신 캐릭터로 받기');
  const el = h('div', { class: 'call call--in', role: 'alertdialog', 'aria-label': title }, h('div', { class: 'call-face' }, avatar(p?.name ?? from, p?.avatar, from)), h('h2', {}, raw(p?.name ?? from)), h('p', {}, r.title ? raw(`${roomTitle(r, c.session.userId)} · `) : null, title), h('div', { class: 'call-bar' }, no, yes), mask);
  const quiet = () => { stop(); note?.close(); el.remove(); call.onChange = () => {}; };
  call.onChange = () => { if (call.state !== 'ended') return; quiet(); if (call.why === 'missed') toast(`${tr(call.video ? '부재중 영상 통화' : '부재중 음성 통화')} · ${p?.name ?? from}`); };
  no.onclick = () => call.decline();
  const take = (b: HTMLButtonElement, look?: VideoLook) => () => void withBusy(b, async () => {
    stop(); el.classList.add('is-taking');
    try {
      if (!await allowLink(c)) { call.decline(); return; }
      const m = await media(call.video, look); if (call.state !== 'ringing') { drop(m); return; }
      quiet(); call.accept(m); showCall(c, call);
    } catch (e) { toast(message(e), 'err'); call.decline(); }
  });
  yes.onclick = take(yes); mask.onclick = take(mask, { ...videoLook(), who: 'avatar', follow: false });
  document.body.append(el); yes.focus();
}
/** 통화 중 화면. 작게 줄이면 위쪽 한 줄만 남아 다른 화면을 쓸 수 있다 */
function showCall(c: MatrixClient, call: Call) {
  const r = c.rooms.get(call.room)!, name = (u: string) => r.members[u]?.name ?? u, stop = call.out ? playTone('wave', { volume: .3 }) : () => {};
  const tiles = h('div', { class: 'call-tiles' }), info = h('p', { class: 'call-info', role: 'status' }), hint = h('small', { class: 'call-hint', hidden: true }, '지금은 두 사람이 같은 와이파이일 때만 이어져요.'),
    unmute = h('button', { class: 'btn btn--block call-unmute', type: 'button', hidden: true }, '눌러서 소리 켜기'), /* 브라우저가 상대 소리를 막으면 한 번 눌러 켠다 */ faces = h('p', { class: 'call-faces' }), mine = h('video', { class: 'call-me', autoplay: true, playsinline: true, 'aria-label': '내 화면' }); mine.muted = true;
  const ctl = (ic: () => SVGElement, label: string, fn: () => Promise<unknown> | void) => {
    const b = h('button', { type: 'button', 'aria-label': label }, ic());
    b.onclick = () => void withBusy(b, async () => { try { await fn(); } catch (e) { if (!(e instanceof DOMException && e.name === 'NotAllowedError')) toast(message(e), 'err'); } }); return b;
  };
  let facing: 'user' | 'environment' = 'user', sharing = false, small = false; const fx = () => call.cam ? dressed.get(call.cam) : undefined;
  let worn: VideoLook | null = null; const lookNow = () => worn = fx()?.look ?? worn ?? videoLook(); lookNow(); // 캐릭터로 받은 통화는 끝까지 캐릭터로. 카메라를 다시 켜도 맨얼굴로 바뀌지 않는다
  const mic = ctl(icMic, '마이크', () => call.setMic(!call.mic));
  const camera = async () => { const l = lookNow(); if (!isPlain(l)) { const x = await dress(l, call.voice, facing); if (call.ended) { x.stop(); return; } await call.setVideo(x.track); return; } const t = (await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 960 }, height: { ideal: 720 } } })).getVideoTracks()[0]!; if (call.ended) { t.stop(); return; } await call.setVideo(t); };
  const cam = ctl(icCam, '카메라', async () => { const on = !!call.cam && !sharing; lookNow(); sharing = false; if (on) await call.setVideo(null); else await camera(); });
  const flip = ctl(icFlip, '앞뒤 카메라 바꾸기', async () => { facing = facing === 'user' ? 'environment' : 'user'; lookNow(); await call.setVideo(null); await camera(); });
  const screen = ctl(icScreen, '화면 함께 보기', async () => {
    if (sharing) { sharing = false; await call.setVideo(null); return; }
    const t = (await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 } })).getVideoTracks()[0]!; if (call.ended) { t.stop(); return; }
    lookNow(); sharing = true; t.onended = () => { if (sharing && call.cam === t) { sharing = false; void call.setVideo(null); } }; await call.setVideo(t);
  });
  const wear = async () => { // 꾸미기 켜기. 이미 켜져 있으면 그대로
    if (sharing) throw new Error('화면 함께 보기를 끄고 눌러 주세요.'); const old = fx(); if (old) return old; const l = lookNow(); await call.setVideo(null); const x = await dress(l, call.voice, facing); if (call.ended) { x.stop(); throw new Error('통화가 끝났어요.'); } await call.setVideo(x.track); return x;
  };
  const looks = ctl(icLook, '영상 꾸미기', async () => { const x = await wear(); (await import('./video-look-ui.ts')).openLook(x, draw); });
  const emotes = h('div', { class: 'call-emotes', hidden: true }, ...EMOTES.map((e) => h('button', { type: 'button', 'aria-label': `${tr('화면에 띄우기')} ${e}`, onclick: () => fx()?.emote(e) }, raw(e))));
  const feel = ctl(icSmile, '하트와 박수 띄우기', async () => { if (emotes.hidden) await wear(); emotes.hidden = !emotes.hidden; });
  screen.hidden = !('getDisplayMedia' in navigator.mediaDevices);
  // 녹음: 모두에게 묻고, 모두 좋다고 하면 이 기기에서 합쳐 저장한다
  let reel: Tape | null = null, wait = 0, limit = 0;
  const keep = async () => {
    const t = reel; reel = null; clearTimeout(limit); if (!t) return;
    try { const f = await t.stop(); await saveFile(f.name, f); memo.file = f; toast('녹음을 이 기기에 저장했어요. 메뉴의 "회의·녹음 정리"에서 글로 바꿀 수 있어요.'); } catch (e) { toast(message(e), 'err'); }
  };
  const rec = ctl(icRec, '통화 녹음', () => {
    if (call.rec) { call.stopRec(); return; }
    if (!recKind()) throw new Error('이 기기에서는 음성을 녹음할 수 없어요.');
    if (!call.askRec()) throw new Error('모두 연결된 뒤에 눌러 주세요. 상대 앱이 옛 버전이면 녹음할 수 없어요.');
    toast('녹음해도 되는지 모두에게 묻고 있어요.'); wait = setTimeout(() => { if (call.rec === 'ask') { call.stopRec(); toast('모두가 답하지 않아 녹음하지 않았어요.', 'err'); } }, 30_000) as unknown as number;
  });
  const asks = new Map<string, { close(): void }>(), who = (dev: string) => name(call.seats.get(dev)?.user ?? '');
  const shut = (dev: string) => { const m = asks.get(dev); asks.delete(dev); m?.close(); }, reply = (dev: string, yes: boolean) => { shut(dev); call.answerRec(dev, yes); };
  const refuse = actBtn('녹음 멈추게 하기', 'btn--ghost', async () => { for (const d of call.taping) call.answerRec(d, false); });
  call.onRec = (dev, what) => {
    if (what === 'ask') { if (!asks.has(dev)) asks.set(dev, openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '통화를 녹음해도 될까요?'), h('p', {}, raw(who(dev))), h('p', {}, '위 사람이 이 통화를 녹음하고 싶어 해요. 모두 좋다고 해야 시작하고, 언제든 멈추게 할 수 있어요.'), acts(actBtn('좋아요', 'btn--block', async () => reply(dev, true)), actBtn('싫어요', 'btn--ghost btn--block', async () => reply(dev, false)))), { label: '통화 녹음', onClose: () => { if (asks.delete(dev)) call.answerRec(dev, false); } })); }
    else if (what === 'on') { clearTimeout(wait); try { const d = new Date(); reel = tape([call.voice, ...[...call.seats.values()].flatMap((s) => s.stream.getAudioTracks())].filter((t): t is MediaStreamTrack => !!t), `${tr('통화 녹음')}-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`); limit = setTimeout(() => call.stopRec(), REC_MAX) as unknown as number; toast('모두 좋다고 해서 녹음을 시작했어요.'); } catch (e) { call.stopRec(); toast(message(e), 'err'); } }
    else if (what === 'no') { clearTimeout(wait); toast('녹음을 원하지 않는 사람이 있어요. 녹음하지 않아요.', 'err'); }
    else if (call.seats.has(dev)) shut(dev); // 상대가 그만뒀다
    else { clearTimeout(wait); void keep(); }
  };
  const again = actBtn('다시 부르기', 'btn--ghost', async () => call.ring()), hang = ctl(icHang, '통화 끝내기', () => call.hangup()); hang.className = 'call-no';
  // 큰 단추는 마이크, 끊기, 카메라 셋만 두고 나머지는 위쪽 점 세 개 안에 모은다
  const named = (b: HTMLButtonElement) => { b.append(h('span', { 'aria-hidden': 'true' }, b.getAttribute('aria-label')!)); return b; };
  const extra = h('div', { class: 'call-extra', hidden: true }, ...[looks, feel, screen, rec].map(named)), extraOn = h('button', { class: 'call-min', type: 'button', 'aria-label': '통화 기능 더 보기', 'aria-expanded': 'false', onclick: () => { extra.hidden = !extra.hidden; extraOn.setAttribute('aria-expanded', String(!extra.hidden)); } }, icMore()); flip.className = 'call-min';
  const sound = h('div', { hidden: true }), shrink = h('button', { class: 'call-min', type: 'button', 'aria-label': '작게 보기' }, icBack());
  const el = h('section', { class: 'call', 'aria-label': tr(call.video ? '영상 통화' : '음성 통화') }, h('header', {}, shrink, h('div', {}, h('b', {}, raw(roomTitle(r, c.session.userId))), info, hint), faces, flip, extraOn), unmute, tiles, mine, sound, h('p', { class: 'call-rec', role: 'status', hidden: true }, '녹음하고 있어요'), emotes, extra, h('div', { class: 'call-bar' }, again, refuse, mic, hang, cam));
  let off = () => {}; // 뒤로 가기는 끊지 않고 작게 줄인다
  const bar = h('button', { class: 'call-mini', type: 'button', hidden: true }), size = (s: boolean) => { off(); off = s ? () => {} : holdBack(() => size(true)); small = s; el.hidden = s; bar.hidden = !s; tick(); (s ? bar : hang).focus(); };
  shrink.onclick = () => size(true); bar.onclick = () => size(false);
  const made = new Map<string, { el: HTMLElement; note: HTMLElement; video?: HTMLVideoElement; voice?: HTMLAudioElement }>();
  unmute.addEventListener('click', () => { unmute.hidden = true; for (const t of made.values()) { void t.voice?.play().catch(() => { unmute.hidden = false; }); void t.video?.play().catch(() => {}); } });
  const tile = (s: Seat) => {
    let t = made.get(s.dev);
    if (!t) { const video = h('video', { autoplay: true, playsinline: true }), voice = h('audio', { autoplay: true }), note = h('small'); video.muted = true; video.srcObject = s.stream; sound.append(voice); t = { video, voice, note, el: h('figure', {}, avatar(name(s.user), r.members[s.user]?.avatar, s.user), video, h('figcaption', {}, raw(name(s.user)), note)) }; made.set(s.dev, t); }
    // 소리는 따로 튼다: video는 그림이 한 장도 오지 않으면(음성 통화, 카메라 끔) 소리까지 시작하지 않는다
    const a = s.stream.getAudioTracks()[0], v = t.voice!; if (a && (v.srcObject as MediaStream | null)?.getAudioTracks()[0] !== a) v.srcObject = new MediaStream([a]);
    if (a && v.paused) void v.play().catch((e) => { if (e instanceof DOMException && e.name === 'NotAllowedError') unmute.hidden = false; });
    if (t.video!.paused && s.stream.getVideoTracks().length) void t.video!.play().catch(() => {});
    t.el.classList.toggle('has-video', s.cam); t.note.textContent = s.state === 'disconnected' ? ` ${tr('연결이 불안정해요')}` : s.state !== 'connected' ? ` ${tr('연결 중')}` : s.mic ? '' : ` ${tr('마이크 꺼짐')}`; return t.el;
  };
  const empty = (u: string) => {
    let t = made.get(u); if (!t) { const note = h('small'); t = { note, el: h('figure', { class: 'is-away' }, avatar(name(u), r.members[u]?.avatar, u), h('figcaption', {}, raw(name(u)), note)) }; made.set(u, t); }
    const said = call.said.get(u); t.note.textContent = ` ${tr(said === 'busy' ? '통화 중' : said === 'declined' ? '지금은 못 받아요' : call.out ? '부르는 중' : '아직 안 들어왔어요')}`; return t.el;
  };
  const tick = () => {
    const s = Math.max(0, Math.floor((Date.now() - call.startedAt) / 1000)), on = [...call.seats.values()].some((x) => x.state === 'connected'), t = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    info.textContent = call.state === 'calling' ? tr('부르는 중') : on ? t : tr('연결 중'); hint.hidden = on || call.state === 'calling' || !noRelay() || s < 10; if (small) bar.textContent = `${tr('통화 중')} ${on ? t : ''}`;
  };
  const wake = navigator.wakeLock?.request('screen').catch(() => null), timer = setInterval(tick, 1000);
  const draw = () => {
    if (call.ended) { clearInterval(timer); clearTimeout(wait); void keep(); for (const d of [...asks.keys()]) shut(d); stop(); off(); el.remove(); bar.remove(); void wake?.then((w) => w?.release()); if (call.why === 'failed') { const mine = p2pOnly(), none = noRelay(), m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '통화가 이어지지 않았어요'), h('p', {}, mine ? '기기끼리 바로 연결만 쓰도록 골라 두어서, 와이파이와 휴대폰 데이터처럼 서로 다른 인터넷끼리는 소리가 오가지 않았어요.' : none ? '서로 다른 인터넷에서는 아직 통화할 수 없어요. 지금은 통화를 이어 주는 서버가 없어서, 와이파이와 휴대폰 데이터처럼 다른 인터넷끼리는 소리가 오가지 않아요.' : '통화 중계 서버로도 이어지지 않았어요. 인터넷이 약하거나, 회사·학교 와이파이가 통화를 막았을 수 있어요.'), h('p', { class: 'muted' }, mine || none ? '같은 와이파이에 있으면 통화할 수 있어요. 메시지는 그대로 쓸 수 있어요.' : '휴대폰 데이터로 바꾸거나 다른 와이파이에서 다시 걸어 보세요.'), acts(mine ? h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: () => { setP2pOnly(false); m.close(); toast('통화 중계 서버를 다시 써요.'); } }, '중계 서버 다시 쓰기') : null, h('button', { class: 'btn btn--block', type: 'button', onclick: () => m.close() }, '확인'))), { label: '통화가 이어지지 않았어요' }); } else toast(END[call.why || 'me']); return; } // 짧은 알림은 놓치기 쉬워 창으로 알린다
    if (call.state === 'talking') stop();
    const seats = [...call.seats.values()], here = new Set(seats.map((s) => s.user)), away = call.people.filter((u) => !here.has(u));
    const next = [...seats.map(tile), ...away.map(empty)];
    if (next.length !== tiles.children.length || next.some((n, i) => tiles.children[i] !== n)) set(tiles, ...next);
    tiles.dataset.n = String(Math.min(4, next.length)); el.classList.toggle('call--full', next.length === 1 && !!seats[0]?.cam); again.hidden = !call.out || !away.length || (call.state !== 'talking' && !call.said.size);
    mic.setAttribute('aria-pressed', String(call.mic)); cam.setAttribute('aria-pressed', String(!!call.cam && !sharing)); screen.setAttribute('aria-pressed', String(sharing)); flip.hidden = !call.cam || sharing;
    rec.setAttribute('aria-pressed', String(call.rec === 'on')); rec.hidden = !call.seats.size; refuse.hidden = !call.taping.size; el.querySelector<HTMLElement>('.call-rec')!.hidden = call.rec !== 'on' && !call.taping.size;
    const v = call.cam; mine.hidden = !v; if (v && (mine.srcObject as MediaStream | null)?.getVideoTracks()[0] !== v) mine.srcObject = new MediaStream([v]); mine.classList.toggle('is-flip', !sharing && facing === 'user' && (!fx() || mirrors(fx()!.look))); looks.hidden = sharing; feel.hidden = sharing || !v; if (!v || sharing) emotes.hidden = true;
    if (seats.length === 1 && call.people.length === 1 && seats[0]!.state === 'connected' && !faces.textContent) void safetyFaces(seats[0]!.pc).then((x) => { faces.textContent = x; faces.title = tr('두 사람 화면의 그림이 같으면 안전한 통화예요'); });
    tick();
  };
  call.onChange = draw; document.body.append(el, bar); off = holdBack(() => size(true)); draw(); hang.focus();
}
