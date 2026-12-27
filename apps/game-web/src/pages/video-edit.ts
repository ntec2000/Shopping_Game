/**
 * 짧은 영상 편집: 앞뒤 자르기, 자막, 배경음악, 색, 표지. 미리 보기와 같은 그림을 그대로 녹화한다.
 * 모두 이 기기 안에서 한다. 고친 것이 없고 1분 이하이면 원래 영상을 그대로 쓴다.
 */
import './video-edit.css';
import { h, raw, set, toast, tr } from '../ui/dom.ts';
import { APP_FONT } from '../ui/font.ts';
import { NONE } from '../ui/beauty.ts';
import { beautyPainter } from '../ui/beauty-gl.ts';
import { fileOf, licName, SONGS } from '../ui/songs.ts';
import { frameAt } from '../talk/video-cover.ts';
import { mediaName } from '../talk/media-name.ts';
import { TONES, toneOf } from '../talk/video-look.ts';
import { CAP_LEN, CAP_MAX, capAt, fade, newCap, span, wrap, type Cap, type CapSpot } from '../talk/app/clip-edit.ts';
import type { Picked } from './video-up.ts';

const mmss = (t: number) => `${Math.floor(t / 60)}:${(Math.floor(t % 60 * 10) / 10).toFixed(1).padStart(4, '0')}`;
const REC = ['video/mp4;codecs=avc1.64003E,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
const TABS = [['cut', '구간'], ['cap', '자막'], ['music', '음악'], ['tone', '색'], ['cover', '표지']] as const;
type Tone = keyof typeof TONES;
const BIG = 20_000_000;

export async function editVideo(body: HTMLElement, f: Blob, known: number, max: number, done: (p: Picked) => void, closed: AbortSignal) {
  const src = URL.createObjectURL(f), v = document.createElement('video'); v.playsInline = true; v.preload = 'auto'; v.src = src;
  await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(new Error('이 영상은 열 수 없어요. MP4나 WEBM을 골라 주세요.')); });
  const dur = Number.isFinite(v.duration) ? v.duration || 0 : known; if (dur < .5) { URL.revokeObjectURL(src); throw new Error('너무 짧은 영상이에요.'); }
  const k = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight, 1)), W = Math.max(2, Math.round(v.videoWidth * k / 2) * 2), H = Math.max(2, Math.round(v.videoHeight * k / 2) * 2);
  const cv = h('canvas', { class: 've-see', width: W, height: H, role: 'img', 'aria-label': '영상 미리 보기' }), g = cv.getContext('2d')!, painter = { it: undefined as ReturnType<typeof beautyPainter> | undefined };
  let from = 0, to = Math.min(dur, max), tab: typeof TABS[number][0] = 'cut', tone: Tone = '', caps: Cap[] = [], spot: CapSpot = 'low', box = true, song = '', own: File | null = null, loud = 60, voice = 100, cover = Math.min(1, to / 3), photo: Blob | null = null, busy = false, frame = 0;

  // ── 그리기: 미리 보기와 녹화가 같은 함수를 쓴다
  const credit = () => { const s = SONGS[song]; return s && s.lic === 'by' ? `♪ ${s.n} · ${s.by} · ${licName(s)}` : ''; };
  const paint = () => {
    const t = v.currentTime; let pic: CanvasImageSource = v;
    if (tone) { if (painter.it === undefined) painter.it = beautyPainter(); const p = painter.it; if (p && !p.lost) { p.draw(v, W, H, NONE, toneOf(tone), null); pic = p.cv; } }
    g.drawImage(pic, 0, 0, W, H); const px = Math.min(W, H) * .062; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (const c of capAt(caps, t)) {
      g.font = `700 ${px}px ${APP_FONT}`; const lines = wrap(c.text, (x) => g.measureText(x).width, W * .84), lh = px * 1.35, y0 = spot === 'top' ? H * .1 + lh / 2 : spot === 'mid' ? H / 2 - (lines.length - 1) * lh / 2 : H * .86 - (lines.length - 1) * lh;
      if (box) { const w = Math.max(...lines.map((x) => g.measureText(x).width)) + px; g.fillStyle = 'rgb(16 16 18 / .78)'; g.beginPath(); g.roundRect((W - w) / 2, y0 - lh / 2 - px * .2, w, lh * lines.length + px * .4, px * .3); g.fill(); }
      lines.forEach((x, i) => { if (!box) { g.lineWidth = px * .18; g.strokeStyle = 'rgb(16 16 18)'; g.strokeText(x, W / 2, y0 + i * lh); } g.fillStyle = 'white'; g.fillText(x, W / 2, y0 + i * lh); });
    }
    const say = credit(); if (say && t < from + 4) { g.font = `600 ${px * .42}px ${APP_FONT}`; g.textAlign = 'left'; g.lineWidth = px * .09; g.strokeStyle = 'rgb(16 16 18)'; g.strokeText(say, W * .03, H * .97, W * .94); g.fillStyle = 'white'; g.fillText(say, W * .03, H * .97, W * .94); } // 저작자 표시는 영상에 남긴다
  };
  // ── 소리: 원래 소리와 배경음악을 섞는다
  let ac: AudioContext | null = null, vg: GainNode, mg: GainNode, out: MediaStreamAudioDestinationNode, playing: AudioBufferSourceNode | null = null; const tunes = new Map<string | File, Promise<AudioBuffer>>();
  const audio = () => { if (ac) return ac; ac = new AudioContext(); vg = ac.createGain(); mg = ac.createGain(); out = ac.createMediaStreamDestination(); ac.createMediaElementSource(v).connect(vg); for (const x of [vg, mg]) { x.connect(ac.destination); x.connect(out); } return ac; };
  const tune = () => { const key = own ?? song; if (!key) return null; let p = tunes.get(key); if (!p) { const c = audio(); p = (typeof key === 'string' ? fetch(fileOf(key)).then((r) => { if (!r.ok) throw new Error('음악을 받지 못했어요. 잠시 뒤에 다시 해 주세요.'); return r.arrayBuffer(); }) : key.arrayBuffer()).then((b) => c.decodeAudioData(b)); p.catch(() => tunes.delete(key)); tunes.set(key, p); } return p; };
  const quiet = () => { try { playing?.stop(); } catch { /* 이미 멈춤 */ } playing = null; };
  const setLoud = () => { if (!ac) return; vg.gain.value = voice / 100; mg.gain.value = loud / 100; };
  const sound = async () => { const c = audio(); await c.resume(); quiet(); setLoud(); const p = tune(); if (p) { const b = await p, n = c.createBufferSource(); n.buffer = b; n.loop = true; n.connect(mg); playing = n; n.start(0, Math.max(0, v.currentTime - from) % b.duration); } };

  // ── 재생
  const playBtn = h('button', { type: 'button', class: 've-play', onclick: () => { if (v.paused) void start(); else stop(); } }, '재생'), clock = h('span', { class: 'num' }), seek = h('input', { type: 'range', min: 0, max: dur, step: .1, value: '0', 'aria-label': '보고 있는 곳', oninput: () => { stop(); show(Number(seek.value)); } });
  const show = (t: number) => { v.currentTime = Math.max(0, Math.min(dur - .05, t)); };
  const tell = () => { clock.textContent = `${mmss(v.currentTime)} / ${mmss(dur)}`; if (document.activeElement !== seek || !v.paused) seek.value = String(v.currentTime); };
  const loop = () => { frame = 0; if (busy) return; if (v.currentTime >= to) stop(); paint(); tell(); if (!v.paused) { if (ac && playing) mg.gain.value = loud / 100 * fade(v.currentTime, to); frame = requestAnimationFrame(loop); } };
  function stop() { v.pause(); quiet(); playBtn.textContent = tr('재생'); }
  async function start() { try { if (v.currentTime < from || v.currentTime >= to - .1) { show(from); await new Promise((ok) => { v.onseeked = ok; }); v.onseeked = redraw; } await sound(); await v.play(); playBtn.textContent = tr('멈춤'); cancelAnimationFrame(frame); loop(); } catch (e) { stop(); toast((e as Error).message, 'err'); } }
  const redraw = () => { if (!busy) { paint(); tell(); } }; v.onseeked = redraw; v.onended = () => { if (!busy) stop(); };
  const end = () => { stop(); cancelAnimationFrame(frame); painter.it?.close(); void ac?.close(); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(src); }; closed.addEventListener('abort', end, { once: true });

  // ── 도구
  const panel = h('div', { class: 've-panel' }), chip = (label: string, on: boolean, run: () => void) => h('button', { type: 'button', class: 've-chip', 'aria-pressed': String(on), onclick: () => { run(); draw(); redraw(); } }, label);
  const line = (label: string, ...kids: HTMLElement[]) => h('div', { class: 've-row', role: 'group', 'aria-label': label }, ...kids);
  const slide = (label: string, lo: number, hi: number, step: number, value: number, text: (v: number) => string, put: (v: number, el: HTMLInputElement) => void) => { const o = h('output', { class: 'num' }, text(value)), i = h('input', { type: 'range', min: lo, max: hi, step, value: String(value), 'aria-label': label, oninput: () => { put(Number(i.value), i); o.textContent = text(Number(i.value)); } }); return h('label', { class: 've-slide' }, h('span', {}, label), i, o); };
  function draw() {
    for (const b of bar.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.t === tab));
    if (tab === 'cut') {
      const say = h('p', { class: 'num', role: 'status' }), move = (which: 'from' | 'to') => (x: number) => { stop(); [from, to] = span(dur, max, which === 'from' ? x : from, which === 'to' ? x : to, which); show(which === 'from' ? from : to - .1); draw(); };
      say.textContent = tr('{0}초를 올려요').replace('{0}', (to - from).toFixed(1));
      const one = (label: string, value: number, which: 'from' | 'to') => { const el = slide(label, 0, Math.round(dur * 10) / 10, .1, value, mmss, () => {}), i = el.querySelector('input')!; i.oninput = () => { el.querySelector('output')!.textContent = mmss(Number(i.value)); stop(); show(Number(i.value)); }; i.onchange = () => move(which)(Number(i.value)); return el; };
      set(panel, one('시작', from, 'from'), one('끝', to, 'to'), say);
    } else if (tab === 'cap') {
      set(panel, h('button', { type: 'button', class: 've-chip', onclick: () => { if (caps.length >= CAP_MAX) { toast('자막은 12개까지예요.', 'err'); return; } stop(); caps.push(newCap(caps, Math.max(from, Math.min(to - .5, v.currentTime)), to)); caps.sort((a, b) => a.from - b.from); draw(); panel.querySelector<HTMLInputElement>(`[data-c="${caps.findIndex((c) => !c.text)}"]`)?.focus(); } }, '지금 장면에 자막 넣기'),
        ...caps.map((c, i) => { const t = h('input', { class: 'inp', 'data-c': String(i), maxlength: CAP_LEN, value: c.text, placeholder: '자막', 'aria-label': tr('{0}번째 자막').replace('{0}', String(i + 1)), oninput: () => { c.text = t.value; redraw(); }, onfocus: () => { stop(); show(c.from + .05); } }); const at = h('span', { class: 'num' }, `${mmss(c.from)} ~ ${mmss(c.to)}`);
          return h('div', { class: 've-cap' }, t, h('div', {}, at, h('button', { type: 'button', class: 've-chip', onclick: () => { const x = v.currentTime; if (x > c.to - .3) { toast('끝보다 앞이어야 해요.', 'err'); return; } c.from = Math.round(x * 10) / 10; draw(); } }, '여기서 시작'), h('button', { type: 'button', class: 've-chip', onclick: () => { const x = v.currentTime; if (x < c.from + .3) { toast('시작보다 뒤여야 해요.', 'err'); return; } c.to = Math.round(x * 10) / 10; draw(); } }, '여기서 끝'), h('button', { type: 'button', class: 've-chip', onclick: () => { caps.splice(i, 1); draw(); redraw(); } }, '지우기'))); }),
        ...(caps.length ? [line('자막 자리', chip('위', spot === 'top', () => { spot = 'top'; }), chip('가운데', spot === 'mid', () => { spot = 'mid'; }), chip('아래', spot === 'low', () => { spot = 'low'; }), chip('검은 바탕', box, () => { box = !box; }))] : [h('p', { class: 'muted' }, '영상을 돌려 보다가 멈추고 자막을 넣어 보세요.')]));
    } else if (tab === 'music') {
      const file = h('input', { type: 'file', accept: 'audio/*', hidden: true, onchange: () => { const x = file.files?.[0]; if (!x) return; if (x.size > 30_000_000) { toast('음악 파일은 30MB까지예요.', 'err'); return; } own = x; song = ''; stop(); draw(); } }), pick = h('select', { class: 'inp', 'aria-label': '앱 음악', onchange: () => { song = pick.value; own = null; stop(); draw(); redraw(); if (song) void start(); } }, h('option', { value: '' }, own ? '내 음악을 쓰고 있어요' : '음악 없음'), ...Object.entries(SONGS).map(([id, s]) => h('option', { value: id, selected: id === song }, raw(`${s.n} · ${s.by}`))));
      set(panel, pick, line('내 음악', h('button', { type: 'button', class: 've-chip', onclick: () => file.click() }, '내 음악 파일 쓰기'), ...(own ? [h('button', { type: 'button', class: 've-chip', onclick: () => { own = null; stop(); draw(); } }, '음악 빼기')] : []), file),
        ...(own ? [h('p', {}, raw(own.name))] : []), ...(own || song ? [slide('음악 크기', 0, 100, 5, loud, String, (x) => { loud = x; setLoud(); })] : []), slide('원래 소리', 0, 100, 5, voice, String, (x) => { voice = x; setLoud(); }),
        h('p', { class: 'muted' }, own ? '내가 만들었거나 쓰도록 허락받은 음악만 넣어 주세요.' : '앱 음악은 누구나 쓸 수 있게 공개된 곡이에요. 필요한 곡은 만든 사람 이름이 영상 처음에 작게 들어가요.'));
    } else if (tab === 'tone') set(panel, line('색', ...(Object.entries(TONES) as [Tone, string][]).map(([id, name]) => chip(name, tone === id, () => { tone = id; }))));
    else {
      const pic = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true, onchange: () => { photo = pic.files?.[0] ?? null; draw(); } });
      set(panel, slide('표지 장면', 0, Math.max(.1, Math.round((to - from) * 10) / 10), .1, cover, (x) => mmss(from + x), (x) => { cover = x; photo = null; stop(); show(from + x); }), line('표지', h('button', { type: 'button', class: 've-chip', onclick: () => pic.click() }, '사진을 표지로'), pic), ...(photo ? [h('p', {}, '고른 사진을 표지로 써요')] : []));
    }
  }
  const bar = h('div', { class: 've-tabs', role: 'group', 'aria-label': '영상 꾸미기' }, ...TABS.map(([id, name]) => h('button', { type: 'button', 'data-t': id, onclick: () => { tab = id; if (id === 'cover') { stop(); show(from + cover); } draw(); } }, name)));

  /** 고른 구간을 처음부터 끝까지 틀면서 그린 그림과 섞은 소리를 녹화한다. 그래서 구간 길이만큼 걸린다 */
  async function render(on: (k: number) => void, signal: AbortSignal): Promise<Blob> {
    const type = typeof MediaRecorder === 'undefined' ? '' : REC.find((t) => MediaRecorder.isTypeSupported(t)) ?? ''; if (!type || !('captureStream' in cv)) throw new Error('이 브라우저에서는 영상을 고칠 수 없어요. 1분 이하 영상을 그대로 올려 주세요.');
    const c = audio(); await tune(); show(from); await new Promise((ok) => { v.onseeked = ok; }); vg.disconnect(c.destination); mg.disconnect(c.destination); // 만드는 동안 스피커로는 내보내지 않는다
    paint(); const rec = new MediaRecorder(new MediaStream([...cv.captureStream(30).getVideoTracks(), ...out.stream.getAudioTracks()]), { mimeType: type, videoBitsPerSecond: 2_200_000, audioBitsPerSecond: 96_000 }), parts: Blob[] = []; rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
    let ok = false; const over = new Promise<void>((yes) => { rec.onstop = () => yes(); rec.onerror = () => yes(); }), finish = () => { if (rec.state !== 'inactive') rec.stop(); v.pause(); quiet(); };
    const away = () => { if (rec.state === 'inactive') return; if (document.hidden) { rec.pause(); v.pause(); void c.suspend(); } else void c.resume().then(() => v.play()).then(() => { rec.resume(); step(); }).catch(finish); }; document.addEventListener('visibilitychange', away); signal.addEventListener('abort', finish, { once: true });
    const step = () => { if (rec.state === 'inactive' || document.hidden) return; const t = v.currentTime; paint(); mg.gain.value = loud / 100 * fade(t, to); on(Math.min(1, (t - from) / (to - from))); if (t >= to || v.ended) { ok = true; finish(); } else requestAnimationFrame(step); };
    try { rec.start(1000); await sound(); await v.play(); step(); await over; } finally { document.removeEventListener('visibilitychange', away); finish(); vg.connect(c.destination); mg.connect(c.destination); }
    if (signal.aborted) throw new DOMException('취소했어요.', 'AbortError'); if (!ok || !parts.length) throw new Error('영상을 만들지 못했어요. 다시 해 주세요.'); return new Blob(parts, { type: type.split(';')[0]! });
  }
  const go = h('button', { type: 'button', class: 'btn btn--primary btn--block btn--lg' }, '다음');
  go.onclick = async () => {
    stop(); caps = caps.filter((c) => c.text.trim()); const same = !tone && !caps.length && !song && !own && voice === 100 && from < .05 && to > dur - .15 && f.size <= BIG;
    let file: Blob = f; const wait = new AbortController();
    try {
      if (!same) {
        busy = true; const meter = h('progress', { max: 1, value: 0 }) as HTMLProgressElement; set(body, h('div', { class: 'vu__wait' }, h('b', {}, '영상을 만들고 있어요'), cv, meter, h('p', { class: 'bd-note' }, '고른 구간만큼 시간이 걸려요. 화면을 켜 두세요.'), h('button', { type: 'button', class: 'btn btn--ghost btn--block', onclick: () => wait.abort() }, '만들기 취소')));
        file = await render((x) => { meter.value = x; }, wait.signal);
      }
      if (file.size > BIG) throw new Error('영상은 20MB까지예요. 더 짧게 골라 주세요.');
      const still = photo ?? await new Promise<Blob>((ok, no) => { const t = from + cover; busy = true; v.onseeked = () => { paint(); const c = h('canvas', { width: Math.round(W * Math.min(1, 480 / Math.max(W, H))), height: Math.round(H * Math.min(1, 480 / Math.max(W, H))) }); c.getContext('2d')!.drawImage(cv, 0, 0, c.width, c.height); c.toBlob((b) => { if (b) ok(b); else no(new Error('표지를 만들지 못했어요.')); }, 'image/jpeg', .82); }; show(t); }).catch(() => frameAt(f, from + cover));
      const type = file === f ? f.type : file.type; done({ file, name: mediaName(type), type, cover: still, seconds: to - from }); // 원래 이름은 쓰지 않는다
    } catch (e) { if ((e as Error).name !== 'AbortError') toast((e as Error).message, 'err'); if (!closed.aborted) layout(); }
  };
  function layout() { busy = false; v.onseeked = redraw; set(body, h('div', { class: 've' }, h('div', { class: 've-stage' }, cv), h('div', { class: 've-time' }, playBtn, seek, clock), panel, bar, go)); draw(); show(from); redraw(); }
  layout();
}
