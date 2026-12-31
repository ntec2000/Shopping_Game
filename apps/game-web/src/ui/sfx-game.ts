/** 게임 소리: 묵직한 북, 날카로운 타격, 잔향을 겹쳐 박진감 있게. Web Audio로 만든 소리에 진짜로 녹음한 효과음(public/sfx, CC0)을 얹는다. 화면 단추 소리(sfx.ts)는 그대로 가볍게 두고, 게임을 열 때만 내려받는다 */
import { audio, awake, sfxOn, type Sfx } from './sfx.ts';

/** 화투판 소리: slap 내려치기, take 쳐서 가져오기, shake 흔들기, bomb 폭탄, stuck 뻑, sweep 싹쓸이, go 고(셀수록 세게), gong 스톱 */
export type GameSfx = Sfx | 'slap' | 'take' | 'shake' | 'bomb' | 'stuck' | 'sweep' | 'go' | 'gong'
  /** 나무·쇠·유리 부딪침, 주사위, 카드 놓기, 칩, 발소리, 광선, 뛰기, 힘 얻기 */
  | 'wood' | 'metal' | 'glass' | 'dice' | 'deal' | 'chip' | 'step' | 'laser' | 'jump' | 'power'
  /** 바퀴 미끄러지는 소리, 관중 함성, 두근거림 */
  | 'skid' | 'cheer' | 'heart';
type Ctx = BaseAudioContext;

/** 소리를 모아 눌러 주는 길(작은 휴대폰 스피커에서도 힘 있게)과 짧은 잔향 */
export interface Bus { c: Ctx; dry: AudioNode; wet: AudioNode; noise: AudioBuffer; /** 음높이 배수(연속으로 성공하면 올라간다) */ up?: number }
export function busOf(c: Ctx, out: AudioNode): Bus {
  const squeeze = c.createDynamicsCompressor(), up = c.createGain(); squeeze.threshold.value = -20; squeeze.ratio.value = 6; squeeze.attack.value = .002; squeeze.release.value = .14; up.gain.value = 1.5; squeeze.connect(up);
  const warmth = c.createWaveShaper(), curve = new Float32Array(1025); for (let i = 0; i < 1025; i++) curve[i] = Math.tanh((i / 512 - 1) * 1.7) / Math.tanh(1.7); warmth.curve = curve; up.connect(warmth).connect(out); // 살짝 찌그러뜨려 단단하게, 넘치지도 않게
  const rate = c.sampleRate, noise = c.createBuffer(1, rate, rate), d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const room = c.createBuffer(2, rate * .7, rate); for (let ch = 0; ch < 2; ch++) { const r = room.getChannelData(ch); for (let i = 0; i < r.length; i++) r[i] = (Math.random() * 2 - 1) * (1 - i / r.length) ** 3.2; }
  const echo = c.createConvolver(), wet = c.createGain(); echo.buffer = room; wet.gain.value = .32; wet.connect(echo).connect(squeeze); return { c, dry: squeeze, wet, noise };
}
const out = (b: Bus, g: AudioNode, wet: number) => { g.connect(b.dry); if (wet) { const w = b.c.createGain(); w.gain.value = wet; g.connect(w).connect(b.wet); } };
/** 음 하나: 시작→끝 주파수 */
export function tone(b: Bus, t: number, f0: number, f1: number, dur: number, vol: number, type: OscillatorType = 'sine', wet = 0, bend = dur) {
  if (b.up) { f0 *= b.up; f1 *= b.up; }
  const o = b.c.createOscillator(), g = b.c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + bend);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .003); g.gain.exponentialRampToValueAtTime(.0001, t + dur); o.connect(g); out(b, g, wet); o.start(t); o.stop(t + dur + .02);
}
/** 잡음 한 줌: 거르는 높이를 f0→f1로 옮긴다 */
export function hiss(b: Bus, t: number, dur: number, vol: number, f0: number, f1 = f0, type: BiquadFilterType = 'bandpass', q = .8, wet = 0, rise = .001) {
  const s = b.c.createBufferSource(), f = b.c.createBiquadFilter(), g = b.c.createGain(); s.buffer = b.noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + rise); g.gain.exponentialRampToValueAtTime(.0001, t + dur); s.connect(f).connect(g); out(b, g, wet); s.start(t, Math.random() * .3, dur + .02);
}
/** 낮은 울림만으로는 휴대폰 스피커에서 안 들려, 중간 높이의 '툭' 소리를 같이 낸다 */
export const kick = (b: Bus, t: number, v = 1, f = 170) => { tone(b, t, f, 46, .24, .9 * v, 'sine', .15, .09); tone(b, t, 430, 150, .07, .5 * v, 'triangle', .1, .05); hiss(b, t, .02, .5 * v, 3200); };
/** 큰북: 가죽 울림과 채 소리 */
const drum = (b: Bus, t: number, v = 1) => { tone(b, t, 132, 58, .5, .95 * v, 'sine', .5, .12); tone(b, t, 236, 120, .16, .35 * v, 'triangle', .3); tone(b, t, 460, 210, .09, .4 * v, 'triangle', .2, .06); hiss(b, t, .05, .55 * v, 900, 300, 'lowpass'); };
/** 화투를 담요 위에 내려치는 소리 */
const slap = (b: Bus, t: number, v = 1) => { hiss(b, t, .035, 1.1 * v, 3400, 1500, 'bandpass', .7, .25); hiss(b, t + .004, .07, .6 * v, 1100, 420, 'bandpass', 1.1); tone(b, t, 210, 74, .11, .75 * v, 'sine', .2, .05); };
const gong = (b: Bus, t: number, v = 1) => { for (const [k, a, d] of [[1, .5, 1.9], [1.48, .32, 1.6], [2.09, .26, 1.2], [2.56, .2, .9], [3.93, .12, .5]] as const) tone(b, t, 146 * k * 1.02, 146 * k, d, a * v, 'sine', .5, .3); hiss(b, t, .12, .3 * v, 2400, 700, 'bandpass', .8, .4); };
export const chord = (b: Bus, t: number, fs: readonly number[], dur: number, v: number, type: OscillatorType = 'sawtooth') => fs.forEach((f) => { tone(b, t, f, f, dur, v / fs.length, type, .4); tone(b, t, f * 1.006, f * 1.006, dur, v / fs.length, type); });
const run = (b: Bus, t: number, fs: readonly number[], gap: number, dur: number, v: number, type: OscillatorType = 'triangle') => fs.forEach((f, i) => { tone(b, t + i * gap, f, f, dur, v, type, .35); tone(b, t + i * gap, f * 2, f * 2, dur * .6, v * .3, 'sine', .3); });

/** 소리 하나를 t에 놓는다. n은 '고'를 몇 번째 부르는지 */
export function voice(b: Bus, kind: GameSfx, t: number, n = 1) {
  switch (kind) {
    case 'tap': hiss(b, t, .018, .3, 2600); tone(b, t, 520, 260, .05, .2, 'triangle'); break;
    case 'flip': hiss(b, t, .07, .45, 1800, 5200, 'bandpass', 1, 0, .02); hiss(b, t + .06, .025, .7, 3000); tone(b, t + .06, 260, 120, .06, .35); break;
    case 'tick': hiss(b, t, .012, .5, 5200); tone(b, t, 1500, 1200, .025, .16, 'square'); break;
    case 'spin': hiss(b, t, .014, .6, 3600); tone(b, t, 420, 260, .03, .25, 'triangle'); break;
    case 'coin': run(b, t, [1319, 1976], .06, .22, .3, 'square'); hiss(b, t, .03, .3, 7000); break;
    case 'correct': kick(b, t, .5); run(b, t, [784, 1175, 1568], .055, .22, .32); break;
    case 'wrong': drum(b, t, .6); tone(b, t, 196, 92, .36, .3, 'sawtooth', .2); tone(b, t, 208, 98, .36, .2, 'sawtooth'); break;
    case 'bid': kick(b, t, .9); hiss(b, t, .05, .7, 2600); tone(b, t, 880, 660, .14, .2, 'square', .2); break;
    case 'popup': run(b, t, [880, 1319, 1760], .05, .24, .3); hiss(b, t, .2, .16, 2000, 9000, 'bandpass', .8, .3, .1); break;
    case 'hit': kick(b, t, 1); hiss(b, t, .07, .95, 3000, 900, 'bandpass', .7, .3); if (n > 2) { drum(b, t, Math.min(1, .4 + n * .08)); hiss(b, t + .01, .16, .35, 5200, 1400, 'bandpass', .6, .5); } break; // 이어 때리면 묵직해진다
    case 'boom': tone(b, t, 120, 30, .8, 1, 'sine', .5, .3); hiss(b, t, .7, 1, 2200, 110, 'lowpass', .7, .6); hiss(b, t, .05, .8, 4200); drum(b, t + .02, .6); tone(b, t, 340, 60, .35, .5, 'sawtooth', .4); for (let i = 0; i < 5; i++) hiss(b, t + .22 + i * .09 + Math.random() * .04, .04, .3 - i * .04, 1500 + Math.random() * 2500, 700, 'bandpass', 1.4, .3); break; // 뒤에 파편이 떨어진다
    case 'combo': kick(b, t, .7); run(b, t, [1047, 1319, 1568, 2093, 2637], .042, .16, .26, 'square'); hiss(b, t, .26, .2, 1500, 9000, 'bandpass', .8, .3, .2); break;
    case 'whoosh': hiss(b, t, .3, .75, 500, 4200, 'bandpass', 1.2, .3, .13); break;
    case 'win': drum(b, t, 1); drum(b, t + .14, .8); [523, 659, 784, 1047].forEach((f, i) => tone(b, t + .02 + i * .09, f, f, .3, .26, 'sawtooth', .4)); chord(b, t + .42, [523, 659, 784, 1047, 1319], 1, .75); drum(b, t + .42, 1); hiss(b, t + .42, .9, .32, 7000, 4000, 'highpass', .5, .4); voice(b, 'cheer', t + .4); break;
    case 'lose': drum(b, t, .8); [392, 349, 311, 233].forEach((f, i) => tone(b, t + i * .15, f, f * .97, .3, .3, 'sawtooth', .4)); drum(b, t + .6, .7); break;
    case 'slap': slap(b, t); break;
    case 'take': slap(b, t, 1); slap(b, t + .085, .8); hiss(b, t + .16, .18, .42, 900, 4600, 'bandpass', 1.1, .2, .08); break;
    case 'shake': for (let i = 0; i < 9; i++) hiss(b, t + i * .042, .03, .4 + (i % 2) * .35, 2600 + (i % 3) * 700); drum(b, t + .4, .8); break;
    case 'bomb': slap(b, t); slap(b, t + .07); slap(b, t + .14); voice(b, 'boom', t + .22); break;
    case 'stuck': slap(b, t, .8); drum(b, t + .09, .9); tone(b, t + .1, 247, 82, .5, .34, 'sawtooth', .4); break;
    case 'sweep': for (let i = 0; i < 5; i++) slap(b, t + i * .055, .6 + i * .1); hiss(b, t + .2, .32, .6, 700, 6500, 'bandpass', 1, .4, .2); drum(b, t + .5, 1); run(b, t + .5, [784, 988, 1175, 1568], .05, .3, .26); break;
    case 'go': { const k = Math.min(5, Math.max(1, n)); for (let i = 0; i < k + 1; i++) drum(b, t + i * .15, .7 + i * .08); const at = t + (k + 1) * .15; drum(b, at, 1); chord(b, at, [196, 294, 392].map((f) => f * 2 ** ((k - 1) / 6)), .5, .7); hiss(b, at, .4, .3, 6000, 3000, 'highpass', .5, .4); break; }
    case 'gong': drum(b, t, 1); gong(b, t, .9); break;
    case 'wood': hiss(b, t, .03, .8, 1500, 700); tone(b, t, 420, 190, .09, .6, 'triangle', .2, .04); break;
    case 'metal': for (const k of [1, 2.76, 5.4]) tone(b, t, 620 * k, 600 * k, .3 / k, .35, 'sine', .4); hiss(b, t, .02, .6, 6000); break;
    case 'glass': for (const k of [1, 1.7, 2.9]) tone(b, t, 1900 * k, 1880 * k, .22, .22, 'sine', .4); hiss(b, t, .09, .6, 7000, 5000, 'highpass'); break;
    case 'dice': for (const d of [0, .07, .16, .22]) { hiss(b, t + d, .02, .7 - d, 2800); tone(b, t + d, 700 - d * 900, 300, .04, .3, 'triangle'); } break;
    case 'deal': hiss(b, t, .09, .6, 1600, 5200, 'bandpass', 1, 0, .03); break;
    case 'chip': for (const d of [0, .045]) tone(b, t + d, 2600, 2200, .05, .35, 'triangle', .2); break;
    case 'step': hiss(b, t, .04, .6, 700, 300, 'lowpass'); break;
    case 'laser': tone(b, t, 1800, 240, .16, .35, 'sawtooth', .2); break;
    case 'jump': tone(b, t, 260, 720, .16, .35, 'triangle', .1); break;
    case 'power': run(b, t, [392, 523, 784, 1047], .045, .18, .28, 'square'); break;
    case 'skid': hiss(b, t, .24, .5, 2300, 1500, 'bandpass', 5, .1, .03); tone(b, t, 980, 760, .2, .1, 'sawtooth'); break;
    case 'cheer': hiss(b, t, 1.3, .42, 900, 1500, 'bandpass', .6, .5, .3); for (let i = 0; i < 14; i++) hiss(b, t + .1 + i * .075 + Math.random() * .04, .03, .3 * (1 - i / 18), 1300 + Math.random() * 1200, 1000, 'bandpass', 1, .4); break; // 함성과 손뼉
    case 'heart': kick(b, t, .7, 120); kick(b, t + .17, .5, 100); break;
  }
}

/** 녹음한 효과음(Kenney, CC0). 파일은 게임을 열 때 받고, 받기 전이나 받지 못했을 때는 위에서 만든 소리만 난다. over: 만든 소리 위에 겹친다 */
const TAKES: Partial<Record<GameSfx, { of: string[]; vol: number; over?: true }>> = {
  hit: { of: ['punch1', 'punch2'], vol: 1, over: true }, boom: { of: ['boom1', 'boom2'], vol: 1, over: true }, bid: { of: ['wood1', 'wood2'], vol: .7, over: true }, win: { of: ['bell'], vol: .45, over: true }, lose: { of: ['soft'], vol: .9, over: true },
  combo: { of: ['glass1', 'glass2'], vol: .4, over: true }, coin: { of: ['coins'], vol: .55, over: true }, slap: { of: ['plank1', 'plank2'], vol: .6, over: true }, bomb: { of: ['boom2'], vol: 1, over: true }, gong: { of: ['bell'], vol: .5, over: true },
  flip: { of: ['card1', 'card2'], vol: .7 }, deal: { of: ['slide1', 'slide2'], vol: .7 }, wood: { of: ['wood1', 'wood2'], vol: .9 }, metal: { of: ['metal1', 'metal2'], vol: .8 }, glass: { of: ['glass1', 'glass2'], vol: .8 },
  dice: { of: ['dice1', 'dice2'], vol: .9 }, chip: { of: ['chip1', 'chip2', 'chips'], vol: .8 }, step: { of: ['step1', 'step2'], vol: .6 }, laser: { of: ['laser1', 'laser2'], vol: .4 }, jump: { of: ['jump'], vol: .8 }, power: { of: ['power'], vol: .9 },
};
const takes = new Map<string, AudioBuffer>(); let asked = false;
/** 게임 화면을 열 때 녹음한 효과음을 미리 받는다(모두 142KB, 한 번만) */
export function warm() {
  const c = audio()?.c; if (asked || !c || !sfxOn()) return; asked = true;
  for (const n of new Set(Object.values(TAKES).flatMap((x) => x.of))) void fetch(`sfx/${n}.mp3`).then((r) => { if (!r.ok) throw new Error(); return r.arrayBuffer(); }).then((d) => c.decodeAudioData(d)).then((d) => { takes.set(n, d); }).catch(() => { /* 만든 소리로 대신한다 */ });
}
let bus: Bus | null = null, last = 0, big = -9999; const at: Partial<Record<GameSfx, number>> = {};
export const live = () => { if (!sfxOn() || document.hidden) return null; const a = audio(); if (!a || a.c.state !== 'running') return null; return bus?.c === a.c ? bus : bus = busOf(a.c, a.out); };
const hears = new Set<(k: GameSfx) => void>();
/** 어떤 소리가 났는지 듣는다(배경 장단이 같이 달아오르게). 돌려주는 함수를 부르면 그만 듣는다 */
export const onPlay = (f: (k: GameSfx) => void) => { hears.add(f); return () => { hears.delete(f); }; };
/** 이어서 성공하면 반음씩 올라가고(최대 9), 틀리거나 잠시 쉬면 처음으로 */
const RISE = new Set<GameSfx>(['coin', 'correct', 'combo', 'popup']);
export const streak = () => { let n = 0, when = -9999; return (k: GameSfx, now: number) => { if (k === 'wrong' || k === 'lose') n = 0; else if (RISE.has(k)) { n = now - when < 2400 ? Math.min(9, n + 1) : 0; when = now; return n; } return 0; }; };
const climb = streak(); let blows = 0, blow = -9999;
/** 게임에서 쓰는 소리. 화면 소리 끄기(효과음)를 그대로 따른다 */
export function play(kind: GameSfx, n = 1) {
  const now = performance.now(); if (now - (at[kind] ?? -99) < (kind === 'tick' || kind === 'spin' ? 45 : 25)) return;
  at[kind] = last = now; if (kind === 'win' || kind === 'lose' || kind === 'boom' || kind === 'gong' || kind === 'bomb') big = now;
  if (kind === 'hit') { blows = now - blow < 900 ? blows + 1 : 1; blow = now; n = Math.max(n, blows); }
  const high = climb(kind, now); hears.forEach((f) => f(kind));
  warm(); awake(() => {
    const at0 = live(); if (!at0) return; const lift = 2 ** (high / 12) * (kind === 'hit' || kind === 'boom' ? .94 + Math.random() * .12 : 1), b = { ...at0, up: lift }, t = b.c.currentTime + .004, x = TAKES[kind], d = x && takes.get(x.of[Math.floor(Math.random() * x.of.length)]!);
    if (!d || x.over) voice(b, kind, t, n);
    if (d) { const s = b.c.createBufferSource(), g = b.c.createGain(); s.buffer = d; s.playbackRate.value = (.94 + Math.random() * .12) * (high ? lift : 1); g.gain.value = x.vol; s.connect(g); out(b, g, .12); s.start(t); } // 같은 소리가 이어져도 조금씩 다르게
  });
}
/** 한 판이 끝난 소리. 게임이 방금 이기고 지는 소리를 냈으면 겹치지 않는다 */
export function finale(good: boolean) { if (performance.now() - big > 900) play(good ? 'win' : 'gong'); }
/** 단추를 눌렀는데 게임이 소리를 내지 않았으면 가볍게 딸깍 소리를 낸다 */
export function press(stage: HTMLElement): () => void {
  const f = (e: Event) => { const t = e.timeStamp; if (e.target instanceof Element && e.target.closest(e.type === 'click' ? 'button, [role="button"], input, label' : 'canvas')) window.setTimeout(() => { if (last < t - 250) play('tap'); }, 30); };
  stage.addEventListener('click', f); stage.addEventListener('pointerup', f); return () => { stage.removeEventListener('click', f); stage.removeEventListener('pointerup', f); }; // 그림판은 밀고 던질 때 click이 오지 않는다
}
