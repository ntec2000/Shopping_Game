/** 배경 음악. 화음과 박자를 적어 두고 그 자리에서 소리를 만든다. 음원 파일이 없어서 저작권도 내려받기도 없다 */
interface Track { name: string; note: string; bpm: number; wave: OscillatorType; chords: readonly (readonly number[])[]; arp: readonly number[]; beat: boolean }
// 화음은 가온 도(60)를 기준으로 한 건반 번호, arp는 여덟 칸에 칠 화음 안의 자리(-1은 쉼)
export const TRACKS: Record<string, Track> = {
  morning: { name: '아침 산책', note: '밝고 가벼운', bpm: 96, wave: 'triangle', chords: [[60, 64, 67, 71], [57, 60, 64, 67], [65, 69, 72, 76], [55, 59, 62, 67]], arp: [0, 2, 1, 3, 2, 1, 3, 2], beat: true },
  cafe: { name: '골목 카페', note: '느긋한', bpm: 78, wave: 'sine', chords: [[62, 65, 69, 72], [55, 59, 65, 69], [60, 64, 67, 71], [57, 61, 64, 67]], arp: [0, -1, 2, 3, -1, 1, 2, -1], beat: true },
  focus: { name: '집중', note: '잔잔하게 이어지는', bpm: 64, wave: 'sine', chords: [[57, 60, 64, 71], [53, 57, 60, 67], [60, 64, 67, 74], [55, 59, 62, 69]], arp: [0, 1, 2, 3, 2, 1, 2, 1], beat: false },
  night: { name: '별 보는 밤', note: '조용한', bpm: 56, wave: 'triangle', chords: [[62, 66, 69, 73], [59, 62, 66, 69], [55, 59, 62, 66], [57, 61, 64, 69]], arp: [0, -1, 3, -1, 2, -1, 1, -1], beat: false },
  market: { name: '장날', note: '신나는', bpm: 124, wave: 'square', chords: [[62, 64, 67, 69], [57, 62, 64, 69], [55, 59, 62, 64], [62, 67, 69, 74]], arp: [0, 1, 2, 3, 1, 2, 3, 2], beat: true },
  rain: { name: '비 오는 창가', note: '차분한', bpm: 68, wave: 'sine', chords: [[64, 67, 71, 74], [60, 64, 67, 71], [57, 60, 64, 67], [59, 63, 66, 69]], arp: [3, -1, 2, 1, -1, 2, 0, -1], beat: false },
  game: { name: '한 판 더', note: '통통 튀는', bpm: 132, wave: 'square', chords: [[57, 60, 64, 69], [53, 57, 60, 65], [60, 64, 67, 72], [55, 59, 62, 67]], arp: [0, 3, 1, 3, 2, 3, 1, 3], beat: true },
  sleep: { name: '잠들기 전', note: '아주 느린', bpm: 44, wave: 'sine', chords: [[60, 64, 67, 72], [53, 57, 60, 64], [57, 60, 64, 67], [55, 59, 62, 65]], arp: [0, -1, 1, -1, 2, -1, 1, -1], beat: false },
};
export const hz = (key: number) => 440 * 2 ** ((key - 69) / 12);
/** n번째 칸(반 박)에 칠 음들. 네 마디가 돌고, 두 번째 바퀴는 한 옥타브 위를 섞어 덜 지루하게 한다 */
export function notesAt(t: Track, n: number) {
  const bar = Math.floor(n / 8), chord = t.chords[bar % 4]!, i = n % 8, k = t.arp[i]!, high = Math.floor(bar / 4) % 2 && i % 4 === 2 ? 12 : 0;
  return { lead: k < 0 ? null : chord[k]! + high, bass: i === 0 || (t.beat && i === 4) ? chord[0]! - 24 : null, pad: i === 0 ? chord : null, hit: t.beat && i % 2 === 0 };
}
let ctx: AudioContext | null = null, out: GainNode | null = null, timer = 0, off = 0, playing = '', step = 0, at = 0, level = .6;
export const now = () => playing;
export const volume = () => level;
export function setVolume(v: number) { level = Math.min(1, Math.max(0, v)); if (ctx && out) out.gain.setTargetAtTime(level * .3, ctx.currentTime, .05); }
function tone(f: number, when: number, len: number, loud: number, wave: OscillatorType) {
  const o = ctx!.createOscillator(), g = ctx!.createGain(); o.type = wave; o.frequency.value = f;
  g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(loud, when + Math.min(.03, len / 4)); g.gain.exponentialRampToValueAtTime(.0001, when + len);
  o.connect(g).connect(out!); o.start(when); o.stop(when + len + .02); o.onended = () => g.disconnect();
}
export function stop() { clearInterval(timer); clearTimeout(off); timer = off = 0; playing = ''; if (ctx && out) { const g = out; g.gain.setTargetAtTime(0, ctx.currentTime, .08); setTimeout(() => g.disconnect(), 500); out = null; } dispatchEvent(new Event('kkb-music')); }
/** minutes가 있으면 그만큼 뒤에 저절로 꺼진다 */
export async function play(id: string, minutes = 0) {
  const t = TRACKS[id]; if (!t) return; if (playing) stop();
  ctx ??= new AudioContext(); await ctx.resume(); out = ctx.createGain(); out.gain.value = level * .3; out.connect(ctx.destination);
  playing = id; step = 0; at = ctx.currentTime + .05; const len = 30 / t.bpm;
  const fill = () => { // 뒤에 있는 탭은 1초에 한 번만 깨므로 2초어치를 미리 넣어 둔다
    if (at < ctx!.currentTime) at = ctx!.currentTime + .05;
    for (; at < ctx!.currentTime + 2; at += len, step++) {
      const n = notesAt(t, step); if (n.lead !== null) tone(hz(n.lead + 12), at, len * 2.4, t.wave === 'square' ? .12 : .35, t.wave); if (n.bass !== null) tone(hz(n.bass), at, len * 4, .5, 'sine');
      if (n.pad) for (const k of n.pad) tone(hz(k), at, len * 8, .09, 'triangle'); if (n.hit) tone(step % 8 === 0 ? 70 : 180, at, .07, step % 4 ? .12 : .3, 'triangle');
    }
  };
  fill(); timer = window.setInterval(fill, 500); if (minutes) off = window.setTimeout(stop, minutes * 60_000); dispatchEvent(new Event('kkb-music'));
}
