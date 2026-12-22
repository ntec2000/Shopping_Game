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
/** 진짜 연주곡: 퍼블릭 도메인·CC0·CC BY만, 60~90초로 다듬어 public/music/아이디.m4a (누를 때만 받는다). 출처는 by·lic·src */
export interface Song { n: string; by: string; cat: string; lic: string; src: string }
export const SONGS: Record<string, Song> = {
  c00: { n: '바흐 골드베르크 변주곡 아리아', by: 'Kimiko Ishizaka', cat: '클래식', lic: 'cc0', src: 'https://archive.org/details/J.S.-Bach-Open-Goldberg-Variations-BWV-988-Piano' },
  c01: { n: '바흐 골드베르크 변주곡 13', by: 'Kimiko Ishizaka', cat: '클래식', lic: 'cc0', src: 'https://archive.org/details/J.S.-Bach-Open-Goldberg-Variations-BWV-988-Piano' },
  c02: { n: '쇼팽 녹턴 Op.9 No.2', by: 'Musopen', cat: '클래식', lic: 'cc0', src: 'https://archive.org/details/musopen-chopin' },
  c03: { n: '쇼팽 녹턴 Op.15 No.1', by: 'Musopen', cat: '클래식', lic: 'cc0', src: 'https://archive.org/details/musopen-chopin' },
  c04: { n: '쇼팽 녹턴 Op.55 No.1', by: 'Musopen', cat: '클래식', lic: 'cc0', src: 'https://archive.org/details/musopen-chopin' },
  c05: { n: '쇼팽 녹턴 Op.27 No.2', by: 'Musopen', cat: '클래식', lic: 'cc0', src: 'https://archive.org/details/musopen-chopin' },
  c06: { n: '쇼팽 화려한 대왈츠 Op.18', by: 'Musopen', cat: '클래식', lic: 'cc0', src: 'https://archive.org/details/musopen-chopin' },
  c07: { n: '쇼팽 즉흥 환상곡', by: 'Musopen', cat: '클래식', lic: 'cc0', src: 'https://archive.org/details/musopen-chopin' },
  c08: { n: '쇼팽 전주곡 빗방울', by: 'Musopen', cat: '클래식', lic: 'cc0', src: 'https://archive.org/details/musopen-chopin' },
  c09: { n: '쇼팽 마주르카 Op.17 No.4', by: 'Musopen', cat: '클래식', lic: 'cc0', src: 'https://archive.org/details/musopen-chopin' },
  c10: { n: '쇼팽 발라드 1번', by: 'Musopen', cat: '클래식', lic: 'cc0', src: 'https://archive.org/details/musopen-chopin' },
  c11: { n: '쇼팽 영웅 폴로네즈', by: 'Musopen', cat: '클래식', lic: 'cc0', src: 'https://archive.org/details/musopen-chopin' },
  c12: { n: '쇼팽 이별의 왈츠', by: 'Luke Faulkner (Musopen)', cat: '클래식', lic: 'pd', src: 'https://archive.org/details/MusopenChopinWaltzOp69no1' },
  k00: { n: 'Gymnopedie No 1', by: 'Kevin MacLeod (incompetech.com)', cat: '피아노', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k01: { n: 'Meditation Impromptu 01', by: 'Kevin MacLeod (incompetech.com)', cat: '피아노', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k02: { n: 'Dreamer', by: 'Kevin MacLeod (incompetech.com)', cat: '잔잔한 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k03: { n: 'Healing', by: 'Kevin MacLeod (incompetech.com)', cat: '잔잔한 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k04: { n: 'Somewhere Sunny', by: 'Kevin MacLeod (incompetech.com)', cat: '잔잔한 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k05: { n: 'Peaceful Desolation', by: 'Kevin MacLeod (incompetech.com)', cat: '잔잔한 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k06: { n: 'Easy Lemon', by: 'Kevin MacLeod (incompetech.com)', cat: '신나는 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k07: { n: 'Carefree', by: 'Kevin MacLeod (incompetech.com)', cat: '신나는 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k08: { n: 'Rollin at 5', by: 'Kevin MacLeod (incompetech.com)', cat: '잔잔한 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k09: { n: 'Night in Venice', by: 'Kevin MacLeod (incompetech.com)', cat: '잔잔한 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k10: { n: 'Fluffing a Duck', by: 'Kevin MacLeod (incompetech.com)', cat: '신나는 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k11: { n: 'Sneaky Snitch', by: 'Kevin MacLeod (incompetech.com)', cat: '신나는 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k12: { n: 'Monkeys Spinning Monkeys', by: 'Kevin MacLeod (incompetech.com)', cat: '신나는 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k13: { n: 'Merry Go', by: 'Kevin MacLeod (incompetech.com)', cat: '신나는 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k14: { n: 'Happy Alley', by: 'Kevin MacLeod (incompetech.com)', cat: '신나는 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k15: { n: 'Life of Riley', by: 'Kevin MacLeod (incompetech.com)', cat: '신나는 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k16: { n: 'Pixel Peeker Polka - faster', by: 'Kevin MacLeod (incompetech.com)', cat: '신나는 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k17: { n: 'Investigations', by: 'Kevin MacLeod (incompetech.com)', cat: '신나는 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k18: { n: 'Wallpaper', by: 'Kevin MacLeod (incompetech.com)', cat: '잔잔한 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k19: { n: 'Airport Lounge', by: 'Kevin MacLeod (incompetech.com)', cat: '잔잔한 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k20: { n: 'Local Forecast - Elevator', by: 'Kevin MacLeod (incompetech.com)', cat: '잔잔한 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k21: { n: 'Clean Soul', by: 'Kevin MacLeod (incompetech.com)', cat: '잔잔한 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k22: { n: 'Daily Beetle', by: 'Kevin MacLeod (incompetech.com)', cat: '잔잔한 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
  k23: { n: 'Inspired', by: 'Kevin MacLeod (incompetech.com)', cat: '잔잔한 음악', lic: 'by', src: 'https://incompetech.com/music/royalty-free/music.html' },
};
export const songName = (id: string) => TRACKS[id]?.name ?? SONGS[id]?.n ?? '';
export const hz = (key: number) => 440 * 2 ** ((key - 69) / 12);
/** n번째 칸(반 박)에 칠 음들. 네 마디가 돌고, 두 번째 바퀴는 한 옥타브 위를 섞어 덜 지루하게 한다 */
export function notesAt(t: Track, n: number) {
  const bar = Math.floor(n / 8), chord = t.chords[bar % 4]!, i = n % 8, k = t.arp[i]!, high = Math.floor(bar / 4) % 2 && i % 4 === 2 ? 12 : 0;
  return { lead: k < 0 ? null : chord[k]! + high, bass: i === 0 || (t.beat && i === 4) ? chord[0]! - 24 : null, pad: i === 0 ? chord : null, hit: t.beat && i % 2 === 0 };
}
/** 음악 화면의 이어 듣기 순서. 비어 있으면 한 곡을 되풀이(프로필 음악처럼) */
let queue: string[] = []; export type Repeat = 'all' | 'one' | 'shuffle'; let repeat: Repeat = 'all';
export function setQueue(ids: string[], r: Repeat = repeat) { queue = ids; repeat = r; }
export const repeatMode = () => repeat;
/** 다음 곡: one은 같은 곡, shuffle은 지금 곡이 아닌 아무 곡 */
export function nextOf(ids: readonly string[], id: string, r: Repeat, rnd = Math.random()) {
  if (!ids.length) return id; if (r === 'one') return id;
  if (r === 'shuffle') { const rest = ids.filter((x) => x !== id); return rest.length ? rest[Math.floor(rnd * rest.length)]! : id; }
  return ids[(ids.indexOf(id) + 1) % ids.length]!;
}
let el: HTMLAudioElement | null = null, ctx: AudioContext | null = null, out: GainNode | null = null, timer = 0, off = 0, playing = '', step = 0, at = 0, level = .6;
export const now = () => playing;
export const volume = () => level;
export function setVolume(v: number) { level = Math.min(1, Math.max(0, v)); if (el) el.volume = level; if (ctx && out) out.gain.setTargetAtTime(level * .3, ctx.currentTime, .05); }
function tone(f: number, when: number, len: number, loud: number, wave: OscillatorType) {
  const o = ctx!.createOscillator(), g = ctx!.createGain(); o.type = wave; o.frequency.value = f;
  g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(loud, when + Math.min(.03, len / 4)); g.gain.exponentialRampToValueAtTime(.0001, when + len);
  o.connect(g).connect(out!); o.start(when); o.stop(when + len + .02); o.onended = () => g.disconnect();
}
export function stop() { el?.pause(); el = null; clearInterval(timer); clearTimeout(off); timer = off = 0; playing = ''; if (ctx && out) { const g = out; g.gain.setTargetAtTime(0, ctx.currentTime, .08); setTimeout(() => g.disconnect(), 500); out = null; } dispatchEvent(new Event('kkb-music')); }
/** minutes가 있으면 그만큼 뒤에 저절로 꺼진다 */
export async function play(id: string, minutes = 0) {
  if (SONGS[id]) { if (playing) stop(); const a = el = new Audio(`./music/${id}.m4a`); a.loop = !queue.includes(id) || repeat === 'one'; a.volume = level;
    a.onended = () => { if (el === a) void play(nextOf(queue, id, repeat)).catch(() => {}); };
    if ('mediaSession' in navigator) { const x = SONGS[id]!; navigator.mediaSession.metadata = new MediaMetadata({ title: x.n, artist: x.by, album: '까까바톡 음악' }); navigator.mediaSession.setActionHandler('nexttrack', () => void play(nextOf(queue, id, repeat === 'one' ? 'all' : repeat)).catch(() => {})); }
    await a.play(); if (el !== a) return; playing = id; if (minutes) off = window.setTimeout(stop, minutes * 60_000); dispatchEvent(new Event('kkb-music')); return; }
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
