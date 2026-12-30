/** 노래 점수: 마이크로 내 음 높이를 이 기기 안에서 재서 점수를 낸다(재미용). 소리는 녹음·저장·전송하지 않는다 */
import { mediaGate } from '../ui/media-gate.ts';
import { acts, h, set, toast, tr } from '../ui/dom.ts';
import { burst } from '../ui/fx.ts';
import { play } from '../ui/sfx-game.ts';
import type { Page } from '../ui/shell.ts';
import { freeScore, midiOf, noteHit, noteName, pitchOf, SONGS, titleOf, type Song } from '../games/sing-rules.ts';

const BEST = 'kkb-sing-best', wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const best = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(BEST) ?? '{}') as Record<string, number>; } catch { return {}; } };

export function singPage(): Page {
  const el = h('div', { class: 'sg' }); let stopNow = () => {}; const gate = mediaGate();
  const menu = () => set(el, h('section', { class: 'sheet' }, h('h2', {}, '노래 점수'),
    h('p', { class: 'muted' }, '마이크로 내 음 높이를 이 기기 안에서만 재요. 녹음하거나 보내지 않아요. 스피커 소리가 마이크로 들어가지 않게 이어폰을 끼면 더 정확해요.'),
    h('h3', {}, '가락 따라 부르기'), h('p', { class: 'muted' }, '저작권이 끝난 가락을 계이름(도레미)으로 불러요. 옥타브는 편한 높이로.'),
    ...SONGS.map((s) => h('button', { type: 'button', class: 'talk-row', onclick: () => void run(s) }, h('span', { class: 'talk-row__t' }, h('b', {}, s.title), h('small', {}, `${tr(s.by)}${best()[s.id] ? ` · ${tr('최고')} ${best()[s.id]}${tr('점')}` : ''}`)))),
    h('h3', {}, '자유롭게 부르기'), h('p', { class: 'muted' }, '아무 노래나 30초 불러요. 소리가 반음 자리에 얼마나 또렷이 앉는지 봐요.'),
    h('button', { type: 'button', class: 'btn btn--block', onclick: () => void run(null) }, '30초 불러 보기')));

  async function run(song: Song | null) {
    let got: MediaStream | null; try { got = await gate.open(() => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false } })); } catch { toast('마이크를 켜지 못했어요. 브라우저에서 마이크를 허락해 주세요.', 'err'); return; }
    if (!got) return; const stream = got;
    const ac = new AudioContext(), src = ac.createMediaStreamSource(stream), an = ac.createAnalyser(); an.fftSize = 2048; src.connect(an);
    let stopped = false; const stop = () => { if (stopped) return; stopped = true; stream.getTracks().forEach((x) => x.stop()); if (ac.state !== 'closed') void ac.close().catch(() => {}); }; stopNow = stop;
    const cv = h('canvas', { class: 'sg-graph', width: 640, height: 240, 'aria-hidden': 'true' }) as HTMLCanvasElement, g = cv.getContext('2d')!;
    const now = h('p', { class: 'sg-now', 'aria-live': 'off' }), say = h('p', { class: 'sg-say', 'aria-live': 'polite' }), combo = h('p', { class: 'sg-combo' });
    const stage = h('section', { class: 'sheet sg-stage' }, h('h2', {}, song ? song.title : tr('자유롭게 부르기')), cv, now, combo, say, h('button', { type: 'button', class: 'btn btn--line', onclick: () => { stop(); menu(); } }, '그만하기'));
    set(el, stage);
    const css = getComputedStyle(el), ink = css.getPropertyValue('--ink').trim() || 'currentColor', lime = css.getPropertyValue('--lime').trim() || ink, line = css.getPropertyValue('--line').trim() || ink;
    const buf = new Float32Array(an.fftSize), trail: number[] = [];
    const sample = () => { an.getFloatTimeDomainData(buf); const hz = pitchOf(buf, ac.sampleRate); return hz ? midiOf(hz) : 0; };
    const draw = (target: number | null) => {
      const W = cv.width, H = cv.height, lo = 45, hi = 81, y = (m: number) => H - ((m - lo) / (hi - lo)) * H; g.clearRect(0, 0, W, H);
      g.strokeStyle = line; g.lineWidth = 1; for (let m = 48; m <= 80; m += 12) { g.beginPath(); g.moveTo(0, y(m)); g.lineTo(W, y(m)); g.stroke(); }
      if (target !== null) { g.fillStyle = lime; for (const o of [-12, 0, 12]) g.fillRect(0, y(target + o) - 6, W, 12); }
      g.strokeStyle = ink; g.lineWidth = 3; g.beginPath(); let pen = false;
      trail.forEach((m, i) => { const x = (i / 120) * W; if (!m) { pen = false; return; } if (pen) g.lineTo(x, y(m)); else g.moveTo(x, y(m)); pen = true; }); g.stroke();
    };
    const push = (m: number) => { trail.push(m); if (trail.length > 120) trail.shift(); };
    let score = 0;
    if (song) {
      say.textContent = tr('준비… 첫 음이 나오면 불러요'); for (let c = 3; c > 0 && !stopped; c--) { now.textContent = String(c); play('tick'); await wait(700); }
      let hits = 0, streak = 0; const beat = 60_000 / song.bpm;
      for (const [m, d] of song.notes) {
        if (stopped) return; now.textContent = tr(noteName(m)); const heard: number[] = [], until = performance.now() + beat * d;
        while (performance.now() < until && !stopped) { const s = sample(); heard.push(s); push(s); draw(m); await wait(40); }
        if (noteHit(m, heard)) { hits++; streak++; if (streak % 5 === 0) { play('combo'); burst(combo, 8); } } else streak = 0;
        combo.textContent = streak > 1 ? tr('{0}연속!').replace('{0}', String(streak)) : '';
      }
      score = Math.round((hits / song.notes.length) * 100);
    } else {
      const heard: number[] = [], end = performance.now() + 30_000;
      while (performance.now() < end && !stopped) { const s = sample(); heard.push(s); push(s); draw(null); now.textContent = s ? tr(noteName(s)) : '·'; say.textContent = tr('{0}초 남았어요').replace('{0}', String(Math.ceil((end - performance.now()) / 1000))); await wait(40); }
      score = freeScore(heard);
    }
    if (stopped) return; stop();
    void import('../talk/talk-points.ts').then((m) => m.evt('sing', `sing:${Date.now()}`)).catch(() => {}); // 참여 포인트(서버가 하루 횟수로 막음)
    const key = song?.id ?? 'free', b = best(), top = score > (b[key] ?? 0); if (top) localStorage.setItem(BEST, JSON.stringify({ ...b, [key]: score }));
    const big = h('p', { class: 'sg-score num' }, String(score)); play(score >= 70 ? 'win' : 'lose');
    set(el, h('section', { class: 'sheet sg-done' }, big, h('h2', {}, titleOf(score)), top ? h('p', {}, '내 최고 기록이에요!') : null, h('p', { class: 'muted' }, '재미로 보는 점수예요.'),
      acts(h('button', { type: 'button', class: 'btn btn--block', onclick: () => void run(song) }, '다시 부르기'), h('button', { type: 'button', class: 'btn btn--line btn--block', onclick: menu }, '다른 노래'))));
    if (score >= 80) burst(big, 16);
  }
  menu();
  return { el, title: '노래 점수', dispose: () => { gate.cancel(); stopNow(); } };
}
