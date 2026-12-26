/** 라이브미팅·라이브 세미나·라이브 방송 화면 (연결과 권한은 p2p/live.ts) */
import { APP_FONT } from '../ui/font.ts';
import './call.css';
import './live.css';
import { acts, h, raw, set, toast, tr, withBusy } from '../ui/dom.ts';
import { icBack, icon } from '../ui/icons.ts';
import { shrinkKeep } from '../ui/image.ts';
import { openModal } from '../ui/modal.ts';
import { holdBack } from '../ui/back.ts';
import { lucide } from '../ui/lucide.ts';
import { saveFile } from '../ui/app-shell.ts';
import { dress } from './call-ui.ts';
import { icMore, icPeople, icSmile } from './menu-ui.ts';
import { newId } from './p2p/index.ts';
import { KINDS, LIVE, LIVE_END, LIVE_MAX, type Ink, type Live, type LiveInfo, type LiveKind, type Peer, type Rule, type Why } from './p2p/live.ts';
import { featureOn } from '../ui/features.ts';
import { bidPanel, newBid } from './live-bid.ts';
import { powerOf } from './room-plus.ts';
import { allowLink, call, closeLive, live as busy, openLive } from './rtc-hub.ts';
import { actBtn, avatar, message, txnId } from './session.ts';
import { EMOTES, isPlain, mirrors, videoLook } from './video-look.ts';
import { kindOf, type MatrixClient, type Room } from './matrix.ts';

const ic = {
  mic: icon('M12 4a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V7a3 3 0 0 0-3-3z', 'M6 11.5a6 6 0 0 0 12 0', 'M12 17.5V21'), cam: icon('M3 7h12v10H3z', 'M15 11l6-3.5v9L15 13'), look: icon('M4 20L15 9', 'M14 4l1 2.500L17.500 7.500 15 8.500 14 11l-1-2.500L10.500 7.500 13 6.500z', 'M19 12v5', 'M16.500 14.500h5'),
  screen: icon('M3 5h18v11H3z', 'M8 20h8', 'M12 16v4'), page: icon('M6 3h9l4 4v14H6z', 'M15 3v4h4', 'M9 12h7', 'M9 16h7'), pen: icon('M4 20l1-4L16 5l3 3L8 19z', 'M14 7l3 3'), hand: icon('M8 12V5.500a1.500 1.500 0 0 1 3 0V11', 'M11 10.500v-6a1.500 1.500 0 0 1 3 0v6', 'M14 11V6a1.500 1.500 0 0 1 3 0v8a7 7 0 0 1-7 7c-3 0-4-1.500-6.500-6a1.500 1.500 0 0 1 2.500-1.500L8 15'),
  chat: icon('M4 5h16v11H10l-5 4v-4H4z'), rec: icon('M12 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14z', 'M12 9.500a2.500 2.500 0 1 0 0 5a2.500 2.500 0 1 0 0-5z'), bid: icon('M13 4l6 6', 'M10 7l6 6', 'M12 5.500l5.500 5.500', 'M13 10l-8 8', 'M12 20h8'), out: icon('M10 4H5v16h5', 'M9 12h11', 'M16 8l4 4-4 4'),
};
const PENS = ['#e5243b', '#1f6feb', '#111111', '#12a150', '#ff9500', '#ffffff'], ENDS: Record<Why, string> = { me: '라이브에서 나왔어요', over: '라이브가 끝났어요', out: '진행자가 내보냈거나 들어갈 수 없는 라이브예요', full: '자리가 찼어요. 잠시 뒤에 다시 들어와 주세요.', other: '다른 기기에서 이 라이브에 들어갔어요' };

/** 라이브 열기: 종류와 제목을 고른다 */
export function startLive(c: MatrixClient, r: Room, first: LiveKind = 'meeting') {
  const boss = powerOf(r, c.session.userId) >= 50, title = h('input', { class: 'inp', maxlength: 40, placeholder: '예: 토요일 모임 회의', 'aria-label': '제목' }), wait = h('input', { type: 'checkbox' });
  const about: Record<LiveKind, string> = { meeting: '모두 말하고 얼굴을 보여 줄 수 있어요', seminar: '발표자만 말하고, 손을 들면 말하게 해 줄 수 있어요', broadcast: '나를 방송하고 모두 톡으로 이야기해요' };
  const pick = (Object.keys(KINDS) as LiveKind[]).filter((k) => boss || k === 'meeting').map((k) => { const b = h('input', { type: 'radio', name: 'live-kind', value: k, checked: k === first }); return { k, b, el: h('label', { class: 'talk-check' }, b, h('span', {}, h('b', {}, KINDS[k]), h('br'), h('small', { class: 'muted' }, about[k]))) }; });
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '라이브 열기'), ...pick.map((x) => x.el), h('label', { class: 'field' }, '제목', title), h('label', { class: 'talk-check' }, wait, h('span', {}, '대기실 켜기 (내가 받아 준 사람만 들어와요)')),
    h('p', { class: 'muted' }, `지금은 시험판이라 나를 빼고 ${LIVE_MAX}명까지 들어올 수 있어요.`),
    actBtn('시작하기', 'btn--block', async () => {
      if (call || busy) throw new Error('이미 통화하고 있어요.'); if (!await allowLink(c)) return;
      const info: LiveInfo = { id: newId(), kind: pick.find((x) => x.b.checked)!.k, title: title.value.trim() };
      await c.event(r.id, 'm.room.message', { msgtype: 'm.text', body: `${KINDS[info.kind]}${info.title ? `: ${info.title}` : ''}`, [LIVE]: info }, txnId()); m.close(); await enterLive(c, r, info, c.session.userId, { wait: wait.checked });
    })), { label: '라이브 열기' });
}
/** auto: 들어가자마자 마이크와 카메라를 켠다. gone: 라이브 화면이 닫힌 뒤 할 일. 들어가지 못했으면 false */
export async function enterLive(c: MatrixClient, r: Room, info: LiveInfo, by: string, rule: Partial<Rule> = {}, more: { auto?: boolean; gone?: () => void; invite?: string } = {}): Promise<boolean> {
  if (call || busy) throw new Error('이미 통화하고 있어요.'); if (!await allowLink(c)) return false; if (busy) return false;
  const lv = openLive(c, r.id, info, (u) => u === by || powerOf(c.rooms.get(r.id) ?? r, u) >= 50); if (Object.values(rule).some(Boolean)) lv.set(rule); show(c, r, lv, more); await lv.enter(); return true;
}

function strokes(g: CanvasRenderingContext2D, list: readonly Ink[], w: number, hh: number) {
  g.lineCap = g.lineJoin = 'round'; for (const x of list) { g.strokeStyle = PENS[x.c]!; g.lineWidth = x.w * w / 320; g.beginPath(); for (let i = 0; i < x.p.length; i += 2) g.lineTo(x.p[i]! * w, x.p[i + 1]! * hh); if (x.p.length === 2) g.lineTo(x.p[0]! * w + .1, x.p[1]! * hh); g.stroke(); }
}
/** 비율을 지켜 칸 안에 그린다 */
function fit(g: CanvasRenderingContext2D, v: CanvasImageSource, vw: number, vh: number, x: number, y: number, w: number, hh: number) { if (!vw || !vh) return; const k = Math.min(w / vw, hh / vh); g.drawImage(v, x + (w - vw * k) / 2, y + (hh - vh * k) / 2, vw * k, vh * k); }

function show(c: MatrixClient, r: Room, lv: Live, more: { auto?: boolean; gone?: () => void; invite?: string }) {
  const name = (u: string) => (c.rooms.get(r.id) ?? r).members[u]?.name ?? u, pic = (u: string) => avatar(name(u), r.members[u]?.avatar, u), kind = KINDS[lv.info.kind];
  let board = false, small = false, chatOn = !!more.gone, facing: 'user' | 'environment' = 'user', fx: Awaited<ReturnType<typeof dress>> | null = null, pen = 0, penW = 2, drawing: number[] | null = null, pages: string[] = [], tape: { stop(): Promise<File> } | null = null, joinedAt = Date.now();
  const btn = (i: () => SVGElement, label: string, fn: () => Promise<unknown> | void) => { const b = h('button', { type: 'button', 'aria-label': label, title: tr(label) }, i()); b.onclick = () => void withBusy(b, async () => { try { await fn(); } catch (e) { if (!(e instanceof DOMException && e.name === 'NotAllowedError' && /화면/.test(label))) toast(e instanceof DOMException && e.name === 'NotAllowedError' ? '주소창 옆 설정에서 마이크와 카메라를 허용해 주세요.' : message(e), 'err'); } }); return b; };

  /* 내 소리, 얼굴, 화면 */
  const mic = btn(ic.mic, '마이크', async () => { if (!lv.mine.voice) await lv.put('voice', (await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })).getAudioTracks()[0]!); lv.setMic(!lv.mic); });
  const camera = async (force = false) => {
    const l = videoLook(); fx = null;
    if (force || !isPlain(l)) { const x = await dress(l, lv.mine.voice, facing); await lv.put('face', x.track); fx = x; }
    else await lv.put('face', (await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 960 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 } } })).getVideoTracks()[0]!);
  };
  const cam = btn(ic.cam, '카메라', async () => { if (lv.mine.face) { await lv.put('face', null); fx = null; } else await camera(); });
  const look = btn(ic.look, '영상 꾸미기', async () => { if (!fx || !lv.mine.face) { await lv.put('face', null); await camera(true); } (await import('./video-look-ui.ts')).openLook(fx!, draw); });
  const screen = btn(ic.screen, '화면 공유', async () => {
    if (lv.mine.screen) { await lv.put('screen', null); return; }
    const t = (await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 } })).getVideoTracks()[0]!; t.contentHint = 'detail'; t.onended = () => { if (lv.mine.screen === t) void lv.put('screen', null); }; await lv.put('screen', t);
  });
  /* 자료: 사진 여러 장을 한 장씩 넘긴다 */
  const files = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, hidden: true }), turn = (n: number) => { if (pages[n - 1]) lv.show({ img: pages[n - 1]!, n, of: pages.length }); };
  files.onchange = () => void (async () => { try { const list = [...files.files ?? []].slice(0, 100); files.value = ''; const out: string[] = []; for (const f of list) { let s = await shrinkKeep(f, 1280); if (s.length > 230_000) s = await shrinkKeep(f, 800); if (s.length <= 230_000) out.push(s); } if (!out.length) throw new Error('보여 줄 수 있는 사진이 없어요.'); pages = out; turn(1); } catch (e) { toast(message(e), 'err'); } })();
  const page = btn(ic.page, '자료 보여 주기', () => { if (lv.page && pages.length) { pages = []; lv.show(null); } else files.click(); });
  const back = actBtn('이전 장', 'btn--sm', async () => turn((lv.page?.n ?? 1) - 1)), next = actBtn('다음 장', 'btn--sm', async () => turn((lv.page?.n ?? 0) + 1)), pageN = h('span', { class: 'num' });
  const paper = btn(ic.pen, '판서', () => { board = !board; draw(); });
  const hand = btn(ic.hand, '손들기', () => lv.setHand(!lv.hand));
  const emotes = h('div', { class: 'call-emotes', hidden: true }, ...EMOTES.map((e) => h('button', { type: 'button', 'aria-label': `${tr('화면에 띄우기')} ${e}`, onclick: () => lv.emote(e) }, raw(e)))), feel = btn(icSmile, '하트와 박수 띄우기', () => { emotes.hidden = !emotes.hidden; draw(); });
  const talk = btn(ic.chat, '채팅', () => { chatOn = !chatOn; draw(); if (chatOn) { said(); line.focus(); } }), peopleN = h('i', { class: 'live-n num' }), people = btn(icPeople, '참여자', () => openPeople()); people.append(peopleN);
  const rec = btn(ic.rec, '녹화', async () => { if (tape) { await stopRec(); return; } tape = record(); lv.set({ rec: true }); }), sale = btn(ic.bid, '경매 물건 올리기', () => newBid(c, r, lv)), out = btn(ic.out, '나가기', () => { if (!lv.can().host) { lv.leave(); return; } const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '라이브에서 나갈까요?'), acts(actBtn('모두 끝내기', 'btn--block', async () => { m.close(); await finish(); }), actBtn('나만 나가기', 'btn--ghost btn--block', async () => { m.close(); lv.leave(); }))), { label: '나가기' }); }); out.className = 'call-no';
  const cast = lv.info.kind === 'broadcast', flag = btn(() => lucide('flag'), '방송 신고', async () => (await import('../pages/club-find.ts')).reportClub(c, r.id, lv.info.title || kind, 'live'));
  const finish = async () => { lv.over(); await c.event(r.id, 'm.room.message', { msgtype: 'm.text', body: '라이브가 끝났어요', [LIVE_END]: { id: lv.info.id } }, txnId()); };

  /* 가운데 큰 화면: 화면 공유, 자료, 판서. 어느 기기에서나 같은 자리에 그려지게 16:9로 고정한다 */
  const big = h('video', { autoplay: true, playsinline: true, muted: true }), sheet = h('img', { alt: '발표 자료' }), ink = h('canvas', { width: 1280, height: 720, 'aria-label': '판서' }), stage = h('div', { class: 'live-stage', hidden: true }, big, sheet, ink); big.muted = true;
  const tools = h('div', { class: 'live-pens', role: 'group', 'aria-label': '펜', hidden: true }, ...PENS.map((p, i) => { const b = h('button', { type: 'button', 'aria-label': `${tr('펜 색')} ${i + 1}`, 'aria-pressed': String(i === 0) }, h('i')); (b.firstChild as HTMLElement).style.background = p; b.onclick = () => { pen = i; tools.querySelectorAll('button').forEach((x, n) => { if (n < PENS.length) x.setAttribute('aria-pressed', String(n === i)); }); }; return b; }),
    h('button', { type: 'button', class: 'live-wide', onclick: () => { penW = penW === 2 ? 4 : 2; } }, '굵기'), h('button', { type: 'button', class: 'live-wide', onclick: () => lv.wipe() }, '모두 지우기'));
  const drawInk = () => { const g = ink.getContext('2d')!; g.clearRect(0, 0, 1280, 720); strokes(g, lv.ink, 1280, 720); if (drawing) strokes(g, [{ c: pen, w: penW, p: drawing }], 1280, 720); if (lv.ink.length && stage.hidden) draw(); };
  const at = (e: PointerEvent) => { const b = ink.getBoundingClientRect(), k = (v: number) => Math.round(Math.max(0, Math.min(1, v)) * 1e4) / 1e4; return [k((e.clientX - b.left) / b.width), k((e.clientY - b.top) / b.height)]; };
  const put = () => { const p = drawing; drawing = null; if (p) lv.draw({ c: pen, w: penW, p }); };
  ink.onpointerdown = (e) => { if (!board || !lv.can().draw) return; ink.setPointerCapture(e.pointerId); drawing = at(e); drawInk(); };
  ink.onpointermove = (e) => { if (!drawing) return; drawing.push(...at(e)); if (drawing.length >= 398) { const last = drawing.slice(-2); put(); drawing = last; } drawInk(); };
  ink.onpointerup = ink.onpointercancel = put;

  /* 사람 칸 */
  const made = new Map<string, { el: HTMLElement; note: HTMLElement; face: HTMLVideoElement; voice: HTMLAudioElement; screen: HTMLVideoElement }>(), grid = h('div', { class: 'call-tiles live-grid' }), sound = h('div', { hidden: true });
  const mineV = h('video', { autoplay: true, playsinline: true }), mineNote = h('small'), mineEl = h('figure', {}, pic(lv.me), mineV, h('figcaption', {}, '나', mineNote)); mineV.muted = true;
  const tile = (p: Peer) => {
    let t = made.get(p.dev);
    if (!t) { t = { face: h('video', { autoplay: true, playsinline: true }), screen: h('video', { autoplay: true, playsinline: true }), voice: h('audio', { autoplay: true }), note: h('small'), el: h('figure') }; t.face.muted = t.screen.muted = true; t.face.srcObject = p.face; t.screen.srcObject = p.screen; t.voice.srcObject = p.voice; set(t.el, pic(p.user), t.face, h('figcaption', {}, raw(name(p.user)), t.note)); sound.append(t.voice, t.screen); made.set(p.dev, t); }
    const s = lv.shown(p); t.voice.muted = !s.mic; for (const [m, st] of [[t.voice, p.voice], [t.face, p.face], [t.screen, p.screen]] as const) if (m.paused && st.getTracks().length) void m.play().catch(() => {});
    t.el.classList.toggle('has-video', s.cam); t.note.textContent = p.state !== 'connected' ? ` ${tr(p.state === 'disconnected' ? '연결이 불안정해요' : '연결 중')}` : `${p.hand ? ' ✋' : ''}${s.mic ? '' : ` ${tr('마이크 꺼짐')}`}`; return t;
  };

  /* 채팅: 대화방의 글을 그대로 쓴다 */
  const log = h('ol', { class: 'live-log', 'aria-live': 'polite' }), line = h('input', { class: 'inp', maxlength: 1000, placeholder: '톡 보내기', 'aria-label': '톡 보내기', autocomplete: 'off' });
  const said = () => { bid?.look(); if (!chatOn) return; const end = log.scrollHeight - log.scrollTop - log.clientHeight < 60, list = (c.rooms.get(r.id) ?? r).msgs.filter((m) => m.ts > joinedAt - 600_000 && !m.deleted && m.body && !m.content?.[LIVE] && !m.content?.[LIVE_END]).slice(-60); set(log, ...list.map((m) => h('li', {}, h('b', {}, raw(name(m.sender))), raw(` ${m.body.slice(0, 500)}`)))); if (end) log.scrollTop = log.scrollHeight; };
  const chat = h('form', { class: 'live-chat', hidden: true }, log, h('div', {}, line, h('button', { class: 'btn', type: 'submit' }, '보내기'))); chat.onsubmit = (e) => { e.preventDefault(); const t = line.value.trim(); if (!t) return; line.value = ''; void c.send(r.id, t, txnId()).catch((x) => { line.value = t; toast(message(x), 'err'); }); };

  /* 녹화 (진행자): 지금 보이는 큰 화면과 얼굴, 모두의 소리를 이 기기에 한 파일로 */
  const record = () => {
    const type = typeof MediaRecorder === 'undefined' ? '' : ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/mp4'].find((t) => MediaRecorder.isTypeSupported(t)) ?? ''; if (!type) throw new Error('이 기기에서는 영상을 녹화할 수 없어요.');
    const cv = h('canvas', { width: 1280, height: 720 }), g = cv.getContext('2d')!, cx = new AudioContext(), mix = cx.createMediaStreamDestination(), heard = new Map<string, GainNode>();
    const hear = (id: string, t: MediaStreamTrack, on: boolean) => { let n = heard.get(id); if (!n) { n = cx.createGain(); cx.createMediaStreamSource(new MediaStream([t])).connect(n).connect(mix); heard.set(id, n); } n.gain.value = on ? 1 : 0; };
    const step = () => {
      for (const p of lv.peers.values()) { const t = p.voice.getAudioTracks()[0]; if (t) hear(p.dev + t.id, t, lv.shown(p).mic); } if (lv.mine.voice) hear(lv.mine.voice.id, lv.mine.voice, lv.mic);
      g.fillStyle = '#17151f'; g.fillRect(0, 0, 1280, 720); const faces: [HTMLVideoElement, string][] = [...[...lv.peers.values()].filter((p) => lv.shown(p).cam).map((p): [HTMLVideoElement, string] => [made.get(p.dev)!.face, name(p.user)]), ...(lv.mine.face ? [[mineV, name(lv.me)] as [HTMLVideoElement, string]] : [])], main = !stage.hidden, W = main ? 1040 : 1280;
      if (main) { const hh = W * 9 / 16, y = (720 - hh) / 2; if (!big.hidden) fit(g, big, big.videoWidth, big.videoHeight, 0, y, W, hh); else { g.fillStyle = '#fff'; g.fillRect(0, y, W, hh); if (!sheet.hidden) fit(g, sheet, sheet.naturalWidth, sheet.naturalHeight, 0, y, W, hh); } g.save(); g.translate(0, y); strokes(g, lv.ink, W, hh); g.restore(); }
      const n = faces.length, cols = main ? 1 : Math.ceil(Math.sqrt(n || 1)), rows = Math.max(1, Math.ceil(n / cols)), w = main ? 240 : 1280 / cols, hh = main ? Math.min(180, 720 / rows) : 720 / rows; g.font = `22px ${APP_FONT}`;
      faces.forEach(([v, who], i) => { const x = (main ? 1040 : 0) + i % cols * w, y = Math.floor(i / cols) * hh; fit(g, v, v.videoWidth, v.videoHeight, x, y, w, hh); g.fillStyle = '#fff'; g.shadowColor = '#000'; g.shadowBlur = 6; g.fillText(who.slice(0, 12), x + 10, y + hh - 12); g.shadowBlur = 0; });
    };
    step(); const timer = setInterval(step, 66), mr = new MediaRecorder(new MediaStream([...cv.captureStream(15).getVideoTracks(), ...mix.stream.getAudioTracks()]), { mimeType: type, videoBitsPerSecond: 1_500_000, audioBitsPerSecond: 64_000 }), parts: Blob[] = [];
    const done = new Promise<File>((ok) => { mr.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); }; mr.onstop = () => { clearInterval(timer); void cx.close(); const d = new Date(); ok(new File(parts, `${tr(kind)}-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.${type.includes('mp4') ? 'mp4' : 'webm'}`, { type })); }; }); mr.start(1000);
    return { stop: () => { if (mr.state !== 'inactive') mr.stop(); return done; } };
  };
  const stopRec = async () => { const t = tape; tape = null; if (!t) return; if (!lv.ended) lv.set({ rec: false }); const f = await t.stop(); await saveFile(f.name, f); toast('녹화를 이 기기에 저장했어요.'); };

  /* 참여자와 진행자 권한 */
  let list: HTMLElement | null = null;
  const drawPeople = () => {
    if (!list?.isConnected) return; const host = lv.can().host, rule = lv.rule, sw = (label: string, key: 'lock' | 'wait' | 'talk' | 'share' | 'draw') => { const b = h('input', { type: 'checkbox', checked: rule[key] }); b.onchange = () => lv.set({ [key]: b.checked }); return h('label', { class: 'talk-check' }, b, h('span', {}, label)); };
    const all = [...lv.peers.values()].sort((a, b) => Number(!!b.hand) - Number(!!a.hand) || a.hand - b.hand), sm = (label: string, fn: () => void) => actBtn(label, 'btn--ghost btn--sm', async () => fn());
    set(list, h('h2', {}, tr(`참여자 ${all.length + 1}명`)), more.invite ? actBtn('방송 주소 복사', 'btn--ghost btn--block', async () => { await navigator.clipboard.writeText(more.invite!); toast('주소를 복사했어요.'); }) : null,
      ...[...lv.waiting.keys()].map((u) => h('div', { class: 'live-man' }, pic(u), h('b', {}, raw(name(u))), h('small', {}, '들어오고 싶어 해요'), h('div', { class: 'club-row' }, actBtn('들어오게 하기', 'btn--sm', async () => lv.admit(u, true)), sm('거절', () => lv.admit(u, false))))),
      ...all.map((p) => { const can = lv.can(p.user), s = lv.shown(p); return h('div', { class: 'live-man' }, pic(p.user), h('b', {}, raw(`${p.hand ? '✋ ' : ''}${name(p.user)}`)), h('small', {}, can.host ? '진행자' : can.talk ? '말할 수 있어요' : '보고 있어요'),
        host && !can.host ? h('div', { class: 'club-row' }, lv.rule.speakers.includes(p.user) ? sm('발표 거두기', () => lv.speaker(p.user, false)) : sm('발표하게 하기', () => lv.speaker(p.user, true)), s.mic ? sm('마이크 끄기', () => lv.hush(p.dev)) : null, s.cam ? sm('카메라 끄기', () => lv.dark(p.dev)) : null, sm('내보내기', () => { if (confirm(tr(`${name(p.user)}님을 내보낼까요? 이 라이브에 다시 들어올 수 없어요.`))) lv.kick(p.user); })) : null); }),
      host ? h('section', { class: 'live-rule' }, h('h3', {}, '진행자 설정'), sw('새로 들어오지 못하게 잠그기', 'lock'), sw('대기실 (받아 준 사람만 들어오기)', 'wait'), sw('모두 말하고 얼굴 보여 주기', 'talk'), sw('모두 화면과 자료 보여 주기', 'share'), sw('모두 판서하기', 'draw'), h('div', { class: 'club-row' }, sm('모두 마이크 끄기', () => lv.hush()), actBtn('모두 끝내기', 'btn--sm', finish))) : null);
  };
  const openPeople = () => { list = h('div', { class: 'sheet talk-ask' }); openModal(list, { label: '참여자' }); drawPeople(); };

  const bid = featureOn('liveauction') ? bidPanel(() => c.rooms.get(r.id) ?? r, lv) : null;
  const info = h('p', { class: 'call-info', role: 'status' }), shrink = h('button', { class: 'call-min', type: 'button', 'aria-label': '작게 보기' }, icBack()), note = h('p', { class: 'live-note', role: 'status', hidden: true }), sky = h('div', { class: 'live-sky', 'aria-hidden': 'true' });
  // 자주 쓰는 단추만 아래에 두고 나머지는 위쪽 점 세 개 안에 이름과 함께 모은다
  const extra = h('div', { class: 'call-extra', hidden: true }, ...[...(cast ? [] : [look]), feel, screen, page, paper, rec, sale, flag].map((b) => { b.append(h('span', { 'aria-hidden': 'true' }, b.getAttribute('aria-label')!)); return b; })), extraOn = h('button', { class: 'call-min', type: 'button', 'aria-label': '기능 더 보기', 'aria-expanded': 'false', onclick: () => { extra.hidden = !extra.hidden; extraOn.setAttribute('aria-expanded', String(!extra.hidden)); } }, icMore());
  const el = h('section', { class: 'call live', 'data-kind': lv.info.kind, 'aria-label': tr(kind) }, h('header', {}, shrink, h('div', {}, h('b', {}, lv.info.title ? raw(lv.info.title) : kind), info), extraOn), h('p', { class: 'call-rec', role: 'status', hidden: true }, '녹화하고 있어요'), note,
    h('div', { class: 'live-main' }, h('div', { class: 'live-see' }, stage, h('div', { class: 'live-turn club-row', hidden: true }, back, pageN, next), tools, grid, bid?.el ?? null, sky), chat), emotes, extra, h('div', { class: 'call-bar' }, mic, cam, cast ? look : null, hand, talk, people, out), files, sound);
  let off = () => {}; // 뒤로 가기는 끊지 않고 작게 줄인다
  const bar = h('button', { class: 'call-mini', type: 'button', hidden: true }), size = (s: boolean) => { off(); off = s ? () => {} : holdBack(() => size(true)); small = s; el.hidden = s; bar.hidden = !s; tick(); (s ? bar : out).focus(); }; shrink.onclick = () => size(true); bar.onclick = () => size(false);
  const seesAll = () => lv.info.kind === 'meeting' || lv.can().host; // 세미나와 방송은 진행자하고만 이어져 있어 몇 명인지 모른다
  const tick = () => { const s = Math.floor((Date.now() - lv.startedAt) / 1000); if (s === 300 && lv.info.kind !== 'meeting' && lv.can().host) void import('./talk-points.ts').then((m) => m.evt('air', `${r.id}|${lv.startedAt}`)).catch(() => {}); const t = `${s >= 3600 ? `${Math.floor(s / 3600)}:` : ''}${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; info.textContent = seesAll() ? `${t} · ${tr(`${lv.peers.size + 1}명`)}` : t; if (small) bar.textContent = `${tr(kind)} ${t}`; };
  const draw = () => {
    if (lv.ended) return; const can = lv.can(), sharer = [...lv.peers.values()].find((p) => lv.shown(p).share), own = lv.mine.screen;
    for (const [d, t] of made) if (!lv.peers.has(d)) { t.voice.remove(); t.screen.remove(); made.delete(d); }
    const tiles = [...lv.peers.values()].map((p) => ({ p, t: tile(p) })).filter(({ p }) => lv.can(p.user).talk || p.hand).map((x) => x.t.el); if (can.talk) tiles.push(mineEl);
    const f = lv.mine.face; if (f && (mineV.srcObject as MediaStream | null)?.getVideoTracks()[0] !== f) mineV.srcObject = new MediaStream([f]); mineEl.classList.toggle('has-video', !!f); mineV.classList.toggle('is-flip', facing === 'user' && (!fx || mirrors(fx.look))); mineNote.textContent = lv.mic ? '' : ` ${tr('마이크 꺼짐')}`;
    if (tiles.length !== grid.children.length || tiles.some((x, i) => grid.children[i] !== x)) set(grid, ...tiles); grid.dataset.n = String(Math.min(tiles.length, 9));
    const src = own ? own : sharer?.screen.getVideoTracks()[0]; if (src && (big.srcObject as MediaStream | null)?.getVideoTracks()[0] !== src) big.srcObject = new MediaStream([src]); if (!src) big.srcObject = null; if (src && big.paused) void big.play().catch(() => {});
    big.hidden = !src; sheet.hidden = !!src || !lv.page; if (lv.page && sheet.src !== lv.page.img) sheet.src = lv.page.img; stage.hidden = !src && !lv.page && !board && !lv.ink.length; stage.classList.toggle('is-paper', !src); el.classList.toggle('has-stage', !stage.hidden);
    const turnBar = el.querySelector<HTMLElement>('.live-turn')!; turnBar.hidden = !lv.page || pages.length < 2; pageN.textContent = lv.page ? `${lv.page.n} / ${lv.page.of}` : ''; back.disabled = lv.page?.n === 1; next.disabled = lv.page?.n === lv.page?.of; tools.hidden = !board || !can.draw; ink.classList.toggle('is-on', board && can.draw);
    const on = (b: HTMLElement, v: boolean, ok = true) => { b.setAttribute('aria-pressed', String(v)); b.hidden = !ok; }; on(mic, lv.mic, can.talk); on(cam, !!f, can.talk); on(look, !!fx && !!f, can.talk); on(screen, !!own, can.share && 'getDisplayMedia' in navigator.mediaDevices); on(page, !!lv.page && !!pages.length, can.share); on(paper, board, can.draw); on(hand, lv.hand, !can.host); on(talk, chatOn); on(rec, !!tape, can.host); on(flag, false, !can.host && kindOf(r) === 'onair'); on(sale, false, can.host && !!bid); on(people, false, seesAll()); on(feel, !emotes.hidden); peopleN.textContent = String(lv.waiting.size || lv.peers.size + 1); peopleN.classList.toggle('is-wait', can.host && !!lv.waiting.size);
    chat.hidden = !chatOn; el.classList.toggle('has-chat', chatOn); el.querySelector<HTMLElement>('.call-rec')!.hidden = !lv.rule.rec;
    const wait = !lv.peers.size && !can.host; note.hidden = !wait && !(can.host && !lv.peers.size); note.textContent = wait ? tr('진행자가 받아 주기를 기다리고 있어요.') : tr(more.invite ? '보는 사람을 기다리고 있어요. 라이브 목록이나 방송 주소로 들어와요.' : '다른 사람이 들어오기를 기다리고 있어요. 대화방의 카드를 누르면 들어올 수 있어요.');
    drawPeople(); tick();
  };
  const timer = setInterval(tick, 1000), wake = navigator.wakeLock?.request('screen').catch(() => null); addEventListener('kkb-talk', said);
  let asked = 0; lv.onChange = () => { if (lv.waiting.size > asked && lv.can().host) toast('들어오고 싶어 하는 사람이 있어요. 참여자를 눌러 주세요.'); asked = lv.waiting.size; draw(); };
  lv.onInk = drawInk; lv.onEmote = (e) => { if (sky.childElementCount > 30) return; const s = h('span', {}, raw(e)); s.style.left = `${15 + Math.random() * 70}%`; s.onanimationend = () => s.remove(); sky.append(s); };
  lv.onTold = (w) => toast({ mute: '진행자가 마이크를 껐어요.', camoff: '진행자가 카메라를 껐어요.', talk: '이제 말할 수 있어요. 마이크를 켜 주세요.', rec: '진행자가 녹화를 시작했어요. 원하지 않으면 나갈 수 있어요.' }[w]);
  lv.onEnd = (why) => { closeLive(lv); clearInterval(timer); bid?.stop(); removeEventListener('kkb-talk', said); void wake?.then((w) => w?.release()); void stopRec().catch((e) => toast(message(e), 'err')); off(); el.remove(); bar.remove(); toast(ENDS[why]); more.gone?.(); };
  document.body.append(el, bar); off = holdBack(() => size(true)); draw(); drawInk(); said(); out.focus(); if (more.auto) { mic.click(); cam.click(); }
}
