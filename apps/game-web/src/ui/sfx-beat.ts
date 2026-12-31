/** 게임 뒤에 깔리는 장단. 게임 갈래마다 가락이 다르고, 잘할수록(때리기, 연속 성공, 막판 초읽기) 북·쇳소리·가락이 하나씩 더해지며 빨라진다. 음원 파일 없이 만든다 */
import { sfxOn } from './sfx.ts';
import { chord, hiss, kick, live, onPlay, tone, type Bus, type GameSfx } from './sfx-game.ts';

/** race 질주, fight 전투, chase 모험·액션, sport 경기, luck 카드·주사위, think 머리싸움, bounce 가볍고 신나는 게임 */
export type Style = 'race' | 'fight' | 'chase' | 'sport' | 'luck' | 'think' | 'bounce';
/** 16칸 한 마디. k 큰북, s 손뼉 북, h 쇳소리, b 저음(숫자=화음의 몇 번째 음, o=한 옥타브 위), a 높은 가락(달아오르면 나온다) */
interface Score { bpm: [number, number]; roots: number[]; minor: boolean; k: string; s: string; h: string; b: string; a: string; lead: OscillatorType; vol: number }
export const SCORES: Record<Style, Score> = {
  race: { bpm: [136, 168], roots: [55, 55, 43.65, 49], minor: true, k: 'x...x...x...x.x.', s: '....x.......x...', h: 'x.xxx.xxx.xxx.xx', b: '00o000o000o00o02', a: '0.1.2.1.3.2.1.2.', lead: 'sawtooth', vol: 1 },
  fight: { bpm: [120, 152], roots: [55, 55, 51.91, 49], minor: true, k: 'x..x..x.x..x..xx', s: '....x..x....x...', h: 'x...x...x...x.x.', b: '0..0..0.0..0..o.', a: '3...2...3..2..1.', lead: 'sawtooth', vol: 1.05 },
  chase: { bpm: [124, 156], roots: [55, 65.41, 43.65, 49], minor: true, k: 'x.....x.x.x.....', s: '....x..x....x..x', h: 'x.x.x.x.x.x.x.xx', b: '0.0o..0.0.0o..12', a: '0.2.3.2.1.2.3...', lead: 'square', vol: .95 },
  sport: { bpm: [108, 136], roots: [55, 55, 73.42, 82.41], minor: false, k: 'x.x.....x.x.....', s: '....x.......x...', h: '..x...x...x...x.', b: '0...0.o.0...0.12', a: '....0.1.....2.3.', lead: 'square', vol: .95 },
  luck: { bpm: [104, 128], roots: [55, 73.42, 65.41, 49], minor: true, k: 'x.....x...x.....', s: '....x.......x...', h: 'x..xx..xx..xx..x', b: '0...1...2...1...', a: '..3...2...1...2.', lead: 'triangle', vol: .75 },
  think: { bpm: [84, 116], roots: [55, 51.91, 43.65, 49], minor: true, k: 'x..x............', s: '................', h: 'x...x...x...x...', b: '0.......0.....0.', a: '0...2...3...2...', lead: 'triangle', vol: .7 },
  bounce: { bpm: [120, 148], roots: [65.41, 49, 55, 43.65], minor: false, k: 'x...x...x...x...', s: '..x...x...x...x.', h: 'x.x.x.x.x.x.x.x.', b: '0..0..o.0..0..2.', a: '0.1.2...3.2.1...', lead: 'triangle', vol: .85 },
};
/** 화음의 몇 번째 음인지(0 밑음, 1 셋째, 2 다섯째, 3 옥타브, o 저음의 옥타브) */
const step = (x: string, minor: boolean) => 2 ** ((x === '1' ? (minor ? 3 : 4) : x === '2' ? 7 : x === '3' || x === 'o' ? 12 : 0) / 12);
/** 소리마다 얼마나 달아오르나 */
const HEAT: Partial<Record<GameSfx, number>> = { hit: .07, boom: .16, combo: .2, coin: .05, correct: .1, popup: .06, win: .3, power: .18, laser: .03, jump: .02, metal: .06, glass: .06, wood: .04, tick: .05, bid: .1, go: .25, slap: .05, take: .1, sweep: .25, bomb: .3, wrong: -.18, lose: -.6 };
const IDLE = 14_000; // 손을 떼고 이만큼 지나면 잦아든다(시작 화면·끝 화면에 계속 울리지 않게)

export function beat(style: Style = 'chase') {
  const sc = SCORES[style]; let timer = 0, n = 0, next = 0, heat = 0, moved = 0, off = () => {}, gain: GainNode | null = null, lane: Bus | null = null, song = false;
  const touch = () => { moved = performance.now(); }, vol = .27 * sc.vol;
  /** 장단만 따로 줄일 수 있는 길. 큰 소리가 날 때 잠깐 비켜 준다 */
  const road = (b: Bus) => { if (lane?.c === b.c) return lane; const g = gain = b.c.createGain(); g.connect(b.dry); return lane = { ...b, dry: g }; };
  const bar = (b: Bus, i: number, t: number, m: number, hot: number) => {
    const on = (p: string) => p[i] !== '.', root = sc.roots[m % 4]!, fill = m % 4 === 3 && i >= 12;
    if (on(sc.k)) kick(b, t, vol * (i ? .9 : 1.1));
    if (on(sc.s) || (fill && hot > .3)) { const v = vol * (fill ? .6 + (i - 12) * .15 : 1); hiss(b, t, .11, v, 1900, 1100, 'bandpass', .7, .2); tone(b, t, 260, 170, .09, v * .8, 'triangle', .1); }
    if (on(sc.h) && (hot > .12 || m > 1)) hiss(b, t, i % 4 === 2 ? .05 : .022, vol * (.22 + hot * .22), 8200, 8200, 'highpass');
    if (on(sc.b) && (m > 0 || style === 'race')) { const f = root * step(sc.b[i]!, sc.minor); tone(b, t, f, f, .13, vol * .42, 'sawtooth'); tone(b, t, f * 4, f * 4, .09, vol * .13, 'square'); } // 네 배음은 저음이 안 나는 휴대폰 스피커용
    if (on(sc.a) && hot > .34) { const f = root * 8 * step(sc.a[i]!, sc.minor); tone(b, t, f, f, .13, vol * (.1 + hot * .2), sc.lead, .35); }
    if (i === 0 && hot > .55 && style !== 'think') chord(b, t, [root * 4, root * 4 * step('1', sc.minor), root * 6], .34, vol * .55);
    if (i === 0 && m > 0 && m % 8 === 0) hiss(b, t, .9, vol * .7, 7000, 3500, 'highpass', .5, .4);
    if (m % 8 === 7 && i === 8 && hot > .3) hiss(b, t, .5, vol * .6, 500, 6500, 'bandpass', 1, .3, .42); // 다음 고비로 끌어올리는 바람 소리
  };
  const run = () => {
    const raw = live(); if (!raw || song || performance.now() - moved > IDLE) { next = 0; return; }
    const b = road(raw), c = b.c; if (next < c.currentTime) { next = c.currentTime + .05; if (n % 16) n += 16 - n % 16; }
    heat = Math.max(0, heat - .006);
    while (next < c.currentTime + .25) {
      const m = Math.floor(n / 16), hot = Math.min(1, heat + Math.min(.45, m * .022)); bar(b, n % 16, next, m, hot);
      n++; next += 60 / (sc.bpm[0] + (sc.bpm[1] - sc.bpm[0]) * hot) / 4;
    }
  };
  const start = () => {
    touch(); if (timer || !sfxOn()) return; n = next = heat = 0; timer = window.setInterval(run, 90);
    for (const e of ['pointerdown', 'pointermove', 'keydown']) window.addEventListener(e, touch, { passive: true });
    const quit = onPlay((k) => { touch(); heat = Math.min(.8, Math.max(0, heat + (HEAT[k] ?? 0))); if (gain && (k === 'boom' || k === 'win' || k === 'lose' || k === 'bomb' || k === 'gong')) { const t = gain.context.currentTime; gain.gain.cancelScheduledValues(t); gain.gain.setTargetAtTime(.25, t, .02); gain.gain.setTargetAtTime(1, t + .45, .25); } });
    off = () => { quit(); for (const e of ['pointerdown', 'pointermove', 'keydown']) window.removeEventListener(e, touch); };
    void import('./music.ts').then((x) => { song = !!x.now(); }).catch(() => {}); // 듣던 음악이 있으면 장단은 쉬고 효과음만 낸다
  };
  return {
    start, touch, heat: (x: number) => { touch(); heat = Math.min(.8, heat + x); },
    stop: () => { clearInterval(timer); timer = n = next = 0; off(); off = () => {}; if (gain) { gain.gain.cancelScheduledValues(0); gain.gain.setTargetAtTime(0, gain.context.currentTime, .06); } gain = lane = null; },
  };
}
/** 게임 칸을 처음 누를 때 장단을 시작한다. 돌려주는 함수를 부르면 멈춘다 */
export function drive(stage: HTMLElement, style?: Style): () => void {
  const b = beat(style); stage.addEventListener('pointerdown', b.start); window.addEventListener('keydown', b.start);
  return () => { b.stop(); stage.removeEventListener('pointerdown', b.start); window.removeEventListener('keydown', b.start); };
}
/** 달리는 차의 엔진 소리. set(속도 0~1, 힘 주는 중)로 높낮이를 바꾼다 */
export function engine() {
  let b: Bus | null = null, g: GainNode | null = null, f: BiquadFilterNode | null = null, os: OscillatorNode[] = [], wind: AudioBufferSourceNode | null = null, wg: GainNode | null = null;
  const stop = () => { if (g && b) { const t = b.c.currentTime; g.gain.setTargetAtTime(0, t, .05); for (const o of os) o.stop(t + .4); wind?.stop(t + .4); } b = g = f = wind = wg = null; os = []; };
  const set = (v: number, push = false) => {
    const now = live(); if (!now) { stop(); return; }
    if (!b || b.c !== now.c) {
      stop(); b = now; const c = b.c; g = c.createGain(); g.gain.value = 0; f = c.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 4; f.connect(g).connect(b.dry);
      os = [['sawtooth', 1], ['square', .5], ['sawtooth', 1.51]].map(([type, k]) => { const o = c.createOscillator(); o.type = type as OscillatorType; o.frequency.value = 70 * (k as number); o.connect(f!); o.start(); return o; });
      wind = c.createBufferSource(); wind.buffer = b.noise; wind.loop = true; const wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 1400; wg = c.createGain(); wg.gain.value = 0; wind.connect(wf).connect(wg).connect(g); wind.start();
    }
    const t = b.c.currentTime, x = Math.min(1.3, Math.max(0, v)), gear = (x * 4) % 1, hz = 70 + x * 95 + gear * 45 + (push ? 35 : 0); // 단이 바뀔 때마다 소리가 뚝 떨어졌다 다시 오른다
    [1, .5, 1.51].forEach((k, i) => os[i]!.frequency.setTargetAtTime(hz * k, t, .06)); f!.frequency.setTargetAtTime(500 + x * 1500 + (push ? 1200 : 0), t, .08); g!.gain.setTargetAtTime(.05 + x * .05 + (push ? .03 : 0), t, .1); wg!.gain.setTargetAtTime(x * 1.6, t, .15);
  };
  return { set, stop };
}
