// 효과음: 음원 파일 없이 Web Audio로 직접 합성한다 (저작권 걱정 없음, 용량 0).
// 소리 끄기는 localStorage 'kkb-sfx' = 'off'. 첫 터치 전에는 브라우저가 소리를 막으므로 그때 깨운다.
export type Sfx = 'tap' | 'coin' | 'correct' | 'wrong' | 'win' | 'lose' | 'tick' | 'bid' | 'popup' | 'hit' | 'boom' | 'combo' | 'spin' | 'flip' | 'whoosh';

const KEY = 'kkb-sfx';
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
export const sfxOn = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export function setSfx(on: boolean) { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* 무시 */ } if (on) play('tap'); }

function ac(): AudioContext | null {
  if (ctx) return ctx;
  const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!C) return null;
  ctx = new C(); master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
  return ctx;
}
/** 게임 소리(sfx-game.ts)가 같은 소리 장치를 쓰게 */
export const audio = () => { const c = ac(); return c && master ? { c, out: master } : null; };
if (typeof window !== 'undefined') {
  // 휴대폰은 손가락을 떼는 때(pointerup·touchend·click)에야 소리를 허락하고, 아이폰은 전화·다른 앱 뒤에 'interrupted'로 멈춘다
  const wake = () => { const c = ac(); if (c && c.state !== 'running' && c.state !== 'closed') void c.resume().catch(() => {}); };
  for (const n of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(n, wake, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx) wake(); });
}
/** 소리 장치가 켜져 있으면 바로, 막 깨어나는 중이면 깨어난 뒤에 낸다(첫 소리가 사라지지 않게). 늦게 깨어나면 버린다 */
export function awake(run: () => void) {
  if (!sfxOn() || document.hidden) return;
  const c = ac(); if (!c) return;
  if (c.state === 'running') { run(); return; }
  const at = performance.now(); void c.resume().then(() => { if (c.state === 'running' && performance.now() - at < 400) run(); }).catch(() => {});
}

/** 짧은 음 하나: 주파수(시작→끝), 길이, 파형, 크기, 시작 지연 */
function tone(f0: number, f1: number, dur: number, type: OscillatorType = 'sine', vol = 0.3, delay = 0) {
  const c = ctx!, t = c.currentTime + delay;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master!); o.start(t); o.stop(t + dur + 0.02);
}
/** 잡음(타격·폭발) */
function noise(dur: number, vol = 0.3, freq = 1200, delay = 0) {
  const c = ctx!, t = c.currentTime + delay;
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = buf; f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol;
  s.connect(f).connect(g).connect(master!); s.start(t);
}
const notes = (fs: number[], gap: number, dur: number, type: OscillatorType = 'triangle', vol = 0.25) => fs.forEach((f, i) => tone(f, f, dur, type, vol, i * gap));

let last = 0;
export function play(kind: Sfx) {
  const now = performance.now(); if (kind === 'tick' && now - last < 60) return; last = now;
  awake(() => sound(kind));
}
function sound(kind: Sfx) {
  switch (kind) {
    case 'tap': tone(900, 600, 0.05, 'triangle', 0.12); break;
    case 'flip': tone(500, 900, 0.07, 'triangle', 0.15); break;
    case 'tick': tone(1500, 1400, 0.03, 'square', 0.05); break;
    case 'spin': tone(1100, 900, 0.025, 'square', 0.06); break;
    case 'coin': notes([988, 1319], 0.07, 0.18, 'square', 0.12); break;
    case 'correct': notes([784, 1047], 0.09, 0.2, 'triangle', 0.25); break;
    case 'wrong': tone(220, 140, 0.32, 'sawtooth', 0.14); tone(233, 150, 0.32, 'square', 0.06); break;
    case 'win': notes([523, 659, 784, 1047, 1319], 0.08, 0.26, 'triangle', 0.22); break;
    case 'lose': notes([392, 330, 262], 0.14, 0.3, 'triangle', 0.2); break;
    case 'bid': tone(660, 440, 0.12, 'square', 0.1); noise(0.06, 0.15, 3000); break;
    case 'popup': notes([880, 1175, 1568], 0.06, 0.22, 'sine', 0.2); break;
    case 'hit': noise(0.09, 0.4, 2400); tone(300, 90, 0.1, 'square', 0.12); break;
    case 'boom': noise(0.45, 0.55, 700); tone(160, 40, 0.4, 'sine', 0.35); break;
    case 'combo': notes([1047, 1319, 1568, 2093], 0.045, 0.12, 'square', 0.1); break;
    case 'whoosh': noise(0.25, 0.25, 900); break;
  }
}
