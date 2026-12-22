/** 자연 소리: 빗소리·파도·새·모닥불을 그 자리에서 만든다(음원 파일 없음, 받기 없음). 음악과 함께 겹쳐 틀 수 있다 */
export const NATURE = { rain: '빗소리', wave: '파도', bird: '새소리', fire: '모닥불' } as const;
export type Nature = keyof typeof NATURE;
import { setVolume, stop as stopMusic, volume } from './music.ts';
let ctx: AudioContext | null = null, out: GainNode | null = null, level = .5;
const on = new Map<Nature, { stop: () => void }>();
export const playingNature = () => [...on.keys()];
export const natureVolume = () => level;
export function setNatureVolume(v: number) { level = Math.min(1, Math.max(0, v)); if (ctx && out) out.gain.setTargetAtTime(level, ctx.currentTime, .1); }

/** 몇 초짜리 잡음을 만들어 되풀이한다. brown은 낮은 소리 쪽(파도·불), white는 고른 소리(비) */
function noise(kind: 'white' | 'brown', sec = 4) {
  const b = ctx!.createBuffer(1, ctx!.sampleRate * sec, ctx!.sampleRate), d = b.getChannelData(0); let last = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; d[i] = kind === 'white' ? w : (last = (last + .02 * w) / 1.02) * 3.5; }
  const s = ctx!.createBufferSource(); s.buffer = b; s.loop = true; return s;
}
function start(k: Nature) {
  const g = ctx!.createGain(); g.connect(out!); const parts: AudioScheduledSourceNode[] = []; let tick = 0;
  if (k === 'rain') { const n = noise('white'), lp = ctx!.createBiquadFilter(), hp = ctx!.createBiquadFilter(); lp.frequency.value = 2400; hp.type = 'highpass'; hp.frequency.value = 300; g.gain.value = .25; n.connect(hp).connect(lp).connect(g); parts.push(n); }
  if (k === 'wave' || k === 'fire') {
    const n = noise('brown'), lp = ctx!.createBiquadFilter(); lp.frequency.value = k === 'wave' ? 900 : 500; n.connect(lp).connect(g); parts.push(n);
    if (k === 'wave') { const lfo = ctx!.createOscillator(), depth = ctx!.createGain(); lfo.frequency.value = .09; depth.gain.value = .35; g.gain.value = .45; lfo.connect(depth).connect(g.gain); lfo.start(); parts.push(lfo); } else g.gain.value = .5;
  }
  const blip = (f0: number, f1: number, len: number, loud: number, type: OscillatorType) => {
    const o = ctx!.createOscillator(), e = ctx!.createGain(), t = ctx!.currentTime + Math.random() * .5; o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(loud, t + .01); e.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(e).connect(g); o.start(t); o.stop(t + len + .02); o.onended = () => e.disconnect();
  };
  if (k === 'bird' || k === 'fire') tick = window.setInterval(() => {
    if (k === 'bird' && Math.random() < .35) { const f = 2200 + Math.random() * 1800; for (let i = 0; i < 2 + Math.floor(Math.random() * 4); i++) setTimeout(() => blip(f, f * (1.2 + Math.random() * .4), .09, .08, 'sine'), i * 110); }
    if (k === 'fire' && Math.random() < .6) blip(900 + Math.random() * 2000, 200, .03, .25, 'square'); // 탁탁 튀는 소리
  }, 400);
  if (k === 'bird') g.gain.value = 1;
  parts.forEach((p) => p.start());
  on.set(k, { stop: () => { clearInterval(tick); g.gain.setTargetAtTime(0, ctx!.currentTime, .2); setTimeout(() => { parts.forEach((p) => { try { p.stop(); } catch { /* 이미 멈춤 */ } }); g.disconnect(); }, 800); } });
}
export async function toggleNature(k: Nature) {
  if (on.has(k)) { on.get(k)!.stop(); on.delete(k); } else { ctx ??= new AudioContext(); await ctx.resume(); if (!out) { out = ctx.createGain(); out.gain.value = level; out.connect(ctx.destination); } start(k); }
  dispatchEvent(new Event('kkb-music'));
}
export function stopNature() { for (const x of on.values()) x.stop(); on.clear(); dispatchEvent(new Event('kkb-music')); }

let sleepT = 0, sleepEnd = 0;
export const sleepLeft = () => (sleepEnd ? Math.max(0, sleepEnd - Date.now()) : 0);
/** minutes 뒤에 음악과 자연 소리를 끈다. 마지막 1분 동안 서서히 작아지고, 끈 뒤 소리 크기는 되돌린다. 0이면 취소 */
export function sleepIn(minutes: number) {
  clearInterval(sleepT); sleepT = 0; sleepEnd = 0; if (!minutes) { dispatchEvent(new Event('kkb-music')); return; }
  const m0 = volume(), n0 = level; sleepEnd = Date.now() + minutes * 60_000;
  sleepT = window.setInterval(() => {
    const left = sleepEnd - Date.now();
    if (left <= 0) { stopMusic(); stopNature(); setVolume(m0); setNatureVolume(n0); clearInterval(sleepT); sleepT = 0; sleepEnd = 0; dispatchEvent(new Event('kkb-music')); return; }
    if (left < 60_000) { setVolume(m0 * left / 60_000); setNatureVolume(n0 * left / 60_000); }
  }, 1000);
  dispatchEvent(new Event('kkb-music'));
}
