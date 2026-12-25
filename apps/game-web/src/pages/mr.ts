/**
 * 악보로 부르기(#/sing?k=mr): 가사·오선지·음정 막대를 보며 부르고 점수를 받는다.
 * 처음 곡은 저작권이 끝난 노래이고 반주는 이 기기가 소리로 만든다. 내 파일은 이 기기에서만 읽고 어디에도 보내거나 저장하지 않는다. 목소리도 재고 바로 버린다.
 */
import './karaoke.css';
import { h, raw, set, toast, tr } from '../ui/dom.ts';
import { APP_FONT } from '../ui/font.ts';
import { mediaGate } from '../ui/media-gate.ts';
import type { Page } from '../ui/shell.ts';
import { lineAt, readSheet, Score, VoiceScore, type Sheet } from '../talk/app/karaoke.ts';
import { MR_SONGS, type MrSong } from '../talk/app/mr-songs.ts';
import { build, readLrc, shapeOf, staffOf, type Play } from '../talk/app/mr.ts';
import { classDist, midiOf, pitchOf, titleOf } from '../games/sing-rules.ts';

const BEST = 'kkb-mr-best', PASS = 70, best = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(BEST) ?? '{}') as Record<string, number>; } catch { return {}; } };
/** 유튜브 화면과 악보 화면 고르기 */
export const modeBar = (mr: boolean) => h('nav', { class: 'kr-mode', 'aria-label': '노래방 화면 고르기' }, h('a', { href: '#/sing', 'aria-current': mr ? undefined : 'page' }, h('b', {}, '유튜브 화면'), h('small', {}, '노래방 회사 영상')), h('a', { href: '#/sing?k=mr', 'aria-current': mr ? 'page' : undefined }, h('b', {}, '악보 화면'), h('small', {}, '가사·음정·점수')));

/** 반주를 소리로 만든다: 낮은음과 화음, 가벼운 박자, 가락 길잡이. 시작 시각을 돌려준다 */
function band(ac: AudioContext, p: Play, beats: number, guide: boolean): number {
  const out = ac.createDynamicsCompressor(), t0 = ac.currentTime + 0.15; out.connect(ac.destination);
  const tone = (at: number, len: number, midi: number, type: OscillatorType, vol: number, hold = 0.3) => {
    const o = ac.createOscillator(), g = ac.createGain(), t = t0 + at; o.type = type; o.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(Math.max(0.0001, vol * hold), t + len * 0.8); g.gain.linearRampToValueAtTime(0, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.02); };
  for (let i = 0; i < beats; i++) tone(i * p.beat, 0.07, i ? 84 : 91, 'sine', 0.2, 0.05);
  for (const c of p.chords) {
    const n = Math.round((c.end - c.at) / p.beat); const [root = 0, , fifth = 0] = c.tones;
    for (let i = 0; i < n; i++) {
      const at = c.at + i * p.beat, down = beats === 3 ? i % 3 === 0 : i % 2 === 0;
      if (down) tone(at, p.beat * 0.95, 36 + (i % beats ? fifth : root) + (root < 4 ? 12 : 0), 'triangle', 0.26); else for (const x of c.tones) tone(at, p.beat * 0.8, 60 + x - (x > 7 ? 12 : 0), 'triangle', 0.07);
      if (down && i === 0) for (const x of c.tones) tone(at, p.beat * n * 0.95, 60 + x - (x > 7 ? 12 : 0), 'sine', 0.035, 0.5);
    }
  }
  if (guide) for (const n of p.sheet.notes) tone(n.at, Math.max(0.12, (n.end - n.at) * 0.96), n.midi + 12, 'sine', 0.1, 0.6);
  return t0;
}

type Job = { id: string; title: string; by: string; sheet: Sheet | null; beat: number; end: number; first: number; bar: number; start: () => Promise<{ time: () => number; over: () => boolean; stop: () => void; el?: HTMLElement }> };

export function mrPage(want = ''): Page {
  const root = h('div', { class: 'club kr-mr' }), gate = mediaGate(); let stopNow = () => {}, gone = false, key = 0, speed = 1, guide = true, chain = -1;
  const choose = <T,>(name: string, all: [T, string][], now: () => T, put: (v: T) => void) => { const el = h('div', { class: 'kr-tabs', role: 'group', 'aria-label': name }), draw = () => set(el, ...all.map(([v, label]) => h('button', { type: 'button', class: 'kr-fair', 'aria-pressed': String(now() === v), onclick: () => { put(v); draw(); } }, label))); draw(); return h('div', { class: 'kr-set' }, h('b', {}, name), el); };

  function menu() {
    stopNow(); stopNow = () => {}; const b = best(); chain = -1;
    let song: File | null = null, words: Sheet | null = null; const fileInput = (accept: string, put: (f: File) => void) => h('input', { type: 'file', accept, hidden: true, onchange: (e: Event) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) put(f); } }) as HTMLInputElement;
    const songB = h('small', {}, '아직 안 골랐어요'), wordB = h('small', {}, '없어도 부를 수 있어요'), go = h('button', { type: 'button', class: 'btn btn--primary', disabled: true, onclick: () => { if (song) void run(mine(song, words)); } }, '내 파일로 부르기') as HTMLButtonElement;
    const songI = fileInput('audio/*,video/mp4,video/webm,.mp3,.m4a,.wav,.ogg', (f) => { song = f; set(songB, raw(f.name)); go.disabled = false; }), wordI = fileInput('.lrc,.txt,text/plain', (f) => void (async () => { const t = f.size > 400_000 ? '' : await f.text(), s = readSheet(t) ?? readLrc(t); if (!s) { toast('가사 파일이 아니에요. LRC나 UltraStar(.txt) 파일을 골라 주세요.', 'err'); return; } words = s; set(wordB, raw(f.name)); })());
    set(root, modeBar(true),
      h('section', { class: 'kr-book' }, h('h2', {}, '악보로 부를 노래'), choose<number>('음 높이', [[-4, '많이 낮게'], [-2, '낮게'], [0, '그대로'], [2, '높게'], [4, '많이 높게']], () => key, (v) => { key = v; }), choose<number>('빠르기', [[0.8, '느리게'], [1, '그대로'], [1.2, '빠르게']], () => speed, (v) => { speed = v; }), choose<boolean>('가락 들려주기', [[true, '켜기'], [false, '끄기']], () => guide, (v) => { guide = v; }),
        h('ul', {}, ...MR_SONGS.map((s) => h('li', {}, h('span', {}, h('b', {}, raw(tr(s.title))), h('small', {}, [tr(s.by), b[s.id] ? tr('최고 {0}점').replace('{0}', String(b[s.id])) : ''].filter(Boolean).join(' · '))), h('button', { type: 'button', class: 'btn btn--sm', onclick: () => void run(ours(s)) }, '부르기')))),
        h('button', { type: 'button', class: 'btn btn--line', onclick: () => { chain = 0; void run(ours(pickOne(''))); } }, '아무 노래나 연속 도전'), h('p', { class: 'muted' }, '70점을 넘으면 다음 노래가 이어져요. 저작권 보호 기간이 끝난 노래만 담았고, 반주는 앱이 직접 만들어요.')),
      h('section', { class: 'kr-own' }, h('h2', {}, '내 반주 파일로 부르기'), h('p', { class: 'muted' }, '내가 쓸 권리가 있는 반주 파일을 골라 주세요. 파일은 이 기기에서만 열고 보내지 않아요. 음표가 든 UltraStar 파일이면 악보와 음정 막대가 나오고, LRC 파일이면 가사가 따라 나와요.'),
        h('button', { type: 'button', class: 'talk-row', onclick: () => songI.click() }, h('span', { class: 'talk-row__t' }, h('b', {}, '반주 파일 고르기'), songB)), h('button', { type: 'button', class: 'talk-row', onclick: () => wordI.click() }, h('span', { class: 'talk-row__t' }, h('b', {}, '가사·음표 파일 고르기'), wordB)), songI, wordI, go));
  }
  const pickOne = (not: string) => { const l = MR_SONGS.filter((s) => s.id !== not); return l[Math.floor(Math.random() * l.length)]!; };
  const ours = (s: MrSong): Job => { const p = build(s, key, speed); return { id: s.id, title: tr(s.title), by: tr(s.by), sheet: p.sheet, beat: p.beat, end: p.end, first: p.first, bar: s.beats * p.beat, start: async () => { const ac = new AudioContext(); await ac.resume(); const t0 = band(ac, p, s.beats, guide); return { time: () => ac.currentTime - t0, over: () => ac.currentTime - t0 > p.end + 0.6, stop: () => { if (ac.state !== 'closed') void ac.close().catch(() => {}); } }; } }; };
  const mine = (f: File, s: Sheet | null): Job => ({ id: '', title: s?.title || f.name.replace(/\.[^.]+$/, ''), by: s?.artist ?? '', sheet: s, beat: 0.5, end: 0, first: 0, bar: 0, start: async () => {
    const url = URL.createObjectURL(f), v = f.type.startsWith('video/'), a = h(v ? 'video' : 'audio', { src: url, playsinline: true, class: 'kr-file' }) as HTMLMediaElement; a.playbackRate = speed;
    try { await a.play(); } catch (e) { URL.revokeObjectURL(url); throw e; } return { time: () => a.currentTime, over: () => a.ended, stop: () => { a.pause(); a.removeAttribute('src'); URL.revokeObjectURL(url); }, el: v ? a : undefined }; } });

  async function run(job: Job) {
    stopNow(); let mic: MediaStream | null = null; try { mic = await gate.open(() => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } })); } catch { toast('마이크를 켜지 못해 점수 없이 불러요.', 'err'); }
    if (gone) { mic?.getTracks().forEach((t) => t.stop()); return; }
    let song: Awaited<ReturnType<Job['start']>>; try { song = await job.start(); } catch { mic?.getTracks().forEach((t) => t.stop()); toast('이 파일은 여기서 틀 수 없어요. MP3나 MP4 파일을 골라 주세요.', 'err'); return; }
    const ac = mic ? new AudioContext() : null, an = ac?.createAnalyser(), buf = new Float32Array(2048); if (ac && an && mic) { an.fftSize = 2048; ac.createMediaStreamSource(mic).connect(an); }
    let live = true, frame = 0; const stop = () => { if (!live) return; live = false; cancelAnimationFrame(frame); clearInterval(tick); song.stop(); mic?.getTracks().forEach((t) => t.stop()); void ac?.close().catch(() => {}); }; stopNow = stop;
    const notes = job.sheet?.notes.filter((n) => !n.free) ?? [], score = notes.length && job.sheet ? new Score() : null, voice = new VoiceScore(), trail: { t: number; m: number }[] = [];
    const bar = h('canvas', { class: 'kr-bar', 'aria-hidden': 'true' }) as HTMLCanvasElement, staff = h('canvas', { class: 'kr-staff', role: 'img', 'aria-label': '지금 부르는 줄의 악보' }) as HTMLCanvasElement, words = h('div', { class: 'kr-words' }), now = h('b', { class: 'num' }, '0');
    set(root, h('section', { class: 'kr-play' }, h('div', { class: 'kr-head' }, h('div', { class: 'kr-name' }, h('b', {}, raw(job.title)), h('small', {}, raw(chain >= 0 ? tr('연속 {0}곡째').replace('{0}', String(chain + 1)) : job.by))), mic ? h('span', { class: 'kr-pt' }, now, h('small', {}, '점')) : null), song.el ?? null, notes.length ? staff : null, notes.length ? bar : null, words, h('button', { type: 'button', class: 'btn btn--line', onclick: menu }, '그만 부르기')));
    const css = getComputedStyle(root), col = (n: string) => css.getPropertyValue(n).trim() || 'currentColor', ink = col('--ink'), ink2 = col('--ink-2'), lime = col('--lime'), line = col('--line');
    const fit = (c: HTMLCanvasElement) => { const r = Math.min(3, devicePixelRatio || 1), w = c.clientWidth, H = c.clientHeight, g = c.getContext('2d')!; if (c.width !== Math.round(w * r)) { c.width = Math.round(w * r); c.height = Math.round(H * r); } g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, H); return { g, w, H }; };
    const lo = Math.min(...notes.map((n) => n.midi)) - 3, hi = Math.max(...notes.map((n) => n.midi)) + 3;
    /** 음정 막대: 노래할 음이 오른쪽에서 다가오고, 내 목소리가 선으로 그려진다 */
    const drawBar = (t: number) => {
      const { g, w, H } = fit(bar), sec = w / 6, x = (s: number) => w * 0.25 + (s - t) * sec, y = (m: number) => H - ((m - lo) / (hi - lo)) * H;
      g.strokeStyle = line; g.lineWidth = 1; for (let s = job.first + Math.ceil((t - 2 - job.first) / (job.bar || 2)) * (job.bar || 2); s < t + 5; s += job.bar || 2) { g.beginPath(); g.moveTo(x(s), 0); g.lineTo(x(s), H); g.stroke(); }
      for (const n of notes) { if (n.end < t - 2 || n.at > t + 5) continue; const on = t >= n.at && t < n.end; g.fillStyle = on || n.end <= t ? lime : line; g.beginPath(); g.roundRect(x(n.at) + 1, y(n.midi) - 7, Math.max(6, (n.end - n.at) * sec - 2), 14, 7); g.fill(); if (on) { g.strokeStyle = ink; g.lineWidth = 1.5; g.stroke(); } }
      g.strokeStyle = ink; g.lineWidth = 3; g.lineCap = 'round'; let pen = false; g.beginPath(); for (const p of trail) { if (!p.m || p.t < t - 2) { pen = false; continue; } const X = x(p.t), Y = y(p.m); if (pen) g.lineTo(X, Y); else g.moveTo(X, Y); pen = true; } g.stroke();
      g.lineWidth = 1.5; g.beginPath(); g.moveTo(w * 0.25, 0); g.lineTo(w * 0.25, H); g.stroke(); };
    /** 오선지: 지금 줄의 음표. 부르는 음에 연두 바탕을 깐다 */
    const drawStaff = (t: number) => {
      const { g, w, H } = fit(staff), l = lineAt(job.sheet!, t)[0]; const gap = 9, base = H / 2 + gap * 2, y = (step: number) => base - step * gap / 2; g.strokeStyle = ink2; g.lineWidth = 1; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(0, base - i * gap); g.lineTo(w, base - i * gap); g.stroke(); }
      if (!l) return; const ns = l.notes.filter((n) => !n.free), all = l.end - l.at, up = ns.some((n) => staffOf(n.midi).step > 12) ? -12 : ns.some((n) => staffOf(n.midi).step < -6) ? 12 : 0;
      for (const n of ns) {
        const X = 18 + ((n.at - l.at) / all) * (w - 40), { step, mark } = staffOf(n.midi + up), Y = y(step), { kind, dot } = shapeOf((n.end - n.at) / job.beat), on = t >= n.at && t < n.end;
        if (on) { g.fillStyle = lime; g.beginPath(); g.roundRect(X - 10, base - gap * 7, 20, gap * 10, 8); g.fill(); g.strokeStyle = ink2; g.lineWidth = 1; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(X - 10, base - i * gap); g.lineTo(X + 10, base - i * gap); g.stroke(); } }
        g.strokeStyle = g.fillStyle = ink; g.lineWidth = 1; for (let s = -2; s >= step; s -= 2) { g.beginPath(); g.moveTo(X - 9, y(s)); g.lineTo(X + 9, y(s)); g.stroke(); } for (let s = 10; s <= step; s += 2) { g.beginPath(); g.moveTo(X - 9, y(s)); g.lineTo(X + 9, y(s)); g.stroke(); }
        g.lineWidth = 1.6; g.beginPath(); g.ellipse(X, Y, 5.4, 4, -0.35, 0, 7); if (kind >= 4) g.fill(); else g.stroke();
        if (kind > 1) { const d = step >= 4 ? 1 : -1, sx = X - d * 5; g.beginPath(); g.moveTo(sx, Y); g.lineTo(sx, Y + d * 28); g.stroke(); if (kind === 8) { g.beginPath(); g.moveTo(sx, Y + d * 28); g.quadraticCurveTo(sx + 8, Y + d * 22, sx + 7, Y + d * 14); g.stroke(); } }
        if (dot) { g.beginPath(); g.arc(X + 9, Y - (step % 2 ? 0 : 3), 1.6, 0, 7); g.fill(); } if (mark) { g.font = `15px ${APP_FONT}`; g.fillText(mark, X - 16, Y + 5); } } };
    let was = 0, shown = '';
    const paint = () => { if (!live) return; const t = song.time(); if (notes.length) { drawBar(t); drawStaff(t); }
      const ls = job.sheet ? lineAt(job.sheet, t) : [], k = `${ls[0]?.at ?? ''}|${ls[0]?.notes.filter((n) => t >= n.at).length ?? 0}`; if (k !== shown) { shown = k; words.replaceChildren(...ls.map((l, i) => h('p', {}, ...l.notes.map((n) => h('span', { class: !i && t >= n.at ? 'is-sung' : '' }, raw(n.word)))))); }
      frame = requestAnimationFrame(paint); };
    const tick = window.setInterval(() => { const t = song.time(); if (song.over()) { stop(); void finish(job, score, voice, !!mic); return; } const dt = t - was; was = t; if (!an || !ac || dt <= 0) return;
      an.getFloatTimeDomainData(buf); const hz = pitchOf(buf, ac.sampleRate); let m = hz ? midiOf(hz) : 0; voice.add(dt, m); if (score && job.sheet) { score.add(job.sheet, t, m); set(now, String(score.value ?? 0)); }
      const near = notes.find((n) => t < n.end)?.midi; if (m && near !== undefined) { while (m - near > 6.5) m -= 12; while (near - m > 6.5) m += 12; if (classDist(m, near) <= 1 && Math.abs(m - near) <= 1) m = near + (m - near) * 0.5; } trail.push({ t, m }); if (trail.length > 80) trail.shift(); }, 50);
    paint();
  }

  async function finish(job: Job, score: Score | null, voice: VoiceScore, mic: boolean) {
    const v = mic ? score?.value ?? voice.value : null, b = best(), top = v !== null && !!job.id && v > (b[job.id] ?? 0); if (top) localStorage.setItem(BEST, JSON.stringify({ ...b, [job.id]: v }));
    if (v !== null) void import('../talk/talk-points.ts').then((m) => m.evt('sing', `sing:${Date.now()}`)).catch(() => {}); // 참여 포인트(서버가 하루 횟수로 막음)
    const pass = chain >= 0 && v !== null && v >= PASS, done = chain; if (pass) chain++;
    set(root, h('section', { class: 'kr-result', role: 'status' }, h('p', {}, raw(job.title)), v === null ? h('b', {}, mic ? '노래가 너무 짧아 점수를 내지 못했어요' : '점수 없이 불렀어요') : h('strong', { class: 'num' }, raw(tr('{0}점').replace('{0}', String(v)))), v === null ? null : h('b', {}, titleOf(v)), top ? h('p', {}, '내 최고 기록이에요!') : null,
      done >= 0 ? h('p', {}, raw(tr(pass ? '연속 {0}곡 성공! 다음 노래가 기다려요' : '연속 도전 {0}곡에서 멈췄어요').replace('{0}', String(chain)))) : null,
      h('div', { class: 'kr-two' }, pass ? h('button', { type: 'button', class: 'btn btn--primary', onclick: () => void run(ours(pickOne(job.id))) }, '다음 노래') : h('button', { type: 'button', class: 'btn btn--primary', onclick: () => { chain = done >= 0 ? 0 : -1; void run(job); } }, '다시 부르기'), h('button', { type: 'button', class: 'btn btn--line', onclick: menu }, '노래 고르기'))));
  }
  menu(); const first = MR_SONGS.find((s) => s.id === want); if (first) queueMicrotask(() => root.querySelectorAll('li')[MR_SONGS.indexOf(first)]?.scrollIntoView({ block: 'center' }));
  return { el: root, title: '노래방', dispose: () => { gone = true; gate.cancel(); stopNow(); } };
}
