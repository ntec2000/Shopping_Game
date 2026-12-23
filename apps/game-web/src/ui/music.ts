/** 음악 틀기. 곡 목록과 출처는 songs.ts, 파일은 누를 때만 받는다 */
import { fileOf, SONGS } from './songs.ts';
export { SONGS };
export const songName = (id: string) => SONGS[id]?.n ?? '';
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
let el: HTMLAudioElement | null = null, off = 0, playing = '', level = .6;
export const now = () => playing;
export const volume = () => level;
export function setVolume(v: number) { level = Math.min(1, Math.max(0, v)); if (el) el.volume = level; }
export function stop() { el?.pause(); el = null; clearTimeout(off); off = 0; playing = ''; dispatchEvent(new Event('kkb-music')); }
/** minutes가 있으면 그만큼 뒤에 저절로 꺼진다. 목록에서 빠진 곡(예전에 앱이 만든 소리 등)은 조용히 넘어간다 */
export async function play(id: string, minutes = 0) {
  const x = SONGS[id]; if (!x) return; if (playing) stop();
  const a = el = new Audio(fileOf(id)); a.loop = !queue.includes(id) || repeat === 'one'; a.volume = level;
  a.onended = () => { if (el === a) void play(nextOf(queue, id, repeat)).catch(() => {}); };
  if ('mediaSession' in navigator) { navigator.mediaSession.metadata = new MediaMetadata({ title: x.n, artist: x.by, album: '까까바톡 음악' }); navigator.mediaSession.setActionHandler('nexttrack', () => void play(nextOf(queue, id, repeat === 'one' ? 'all' : repeat)).catch(() => {})); }
  await a.play(); if (el !== a) return; playing = id; if (minutes) off = window.setTimeout(stop, minutes * 60_000); dispatchEvent(new Event('kkb-music'));
}
