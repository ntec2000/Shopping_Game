/** 노래 점수(화면 없음): 마이크 소리에서 음 높이를 찾고, 악보와 견줘 점수를 낸다. 소리는 저장하지 않는다 */

/** 자기 상관으로 기본 음 높이(Hz). 소리가 작거나 못 찾으면 0 */
export function pitchOf(buf: Float32Array, rate: number): number {
  let rms = 0; for (const x of buf) rms += x * x; if (Math.sqrt(rms / buf.length) < 0.015) return 0;
  const min = Math.floor(rate / 1100), max = Math.min(buf.length >> 1, Math.ceil(rate / 70)); // 사람 목소리 70~1100Hz
  let best = 0, lag = 0, prev = 1;
  const corr = (k: number) => { let s = 0, a = 0, b = 0; for (let i = 0; i + k < buf.length; i++) { s += buf[i]! * buf[i + k]!; a += buf[i]! ** 2; b += buf[i + k]! ** 2; } return s / Math.sqrt(a * b || 1); };
  for (let k = min; k <= max; k++) { const c = corr(k); if (c > best && prev < c) { best = c; lag = k; } prev = c; if (best > 0.9 && c < best - 0.2) break; }
  if (best < 0.75 || !lag) return 0;
  const a = corr(lag - 1), b = corr(lag), c = corr(lag + 1), shift = (a - c) / (2 * (a - 2 * b + c) || 1); // 꼭짓점을 고르게 맞춘다
  return rate / (lag + (Number.isFinite(shift) ? shift : 0));
}
export const midiOf = (hz: number) => 69 + 12 * Math.log2(hz / 440);
const NAMES = ['도', '도#', '레', '레#', '미', '파', '파#', '솔', '솔#', '라', '라#', '시'];
export const noteName = (m: number) => NAMES[((Math.round(m) % 12) + 12) % 12]!;
/** 옥타브를 무시한 반음 거리(0~6) */
export const classDist = (a: number, b: number) => { const d = (((a - b) % 12) + 12) % 12; return Math.min(d, 12 - d); };

/** 저작권이 끝난 가락만(작곡가 사후 70년 넘음). 가사 대신 계이름으로 부른다. [음(MIDI), 박] */
export interface Song { id: string; title: string; by: string; bpm: number; notes: [number, number][] }
const t = (s: string): [number, number][] => s.trim().split(/\s+/).map((x) => { const [n, d] = x.split(':'); return [Number(n), Number(d ?? 1)]; });
export const SONGS: Song[] = [
  { id: 'star', title: '작은 별', by: '프랑스 옛 노래', bpm: 100, notes: t('60 60 67 67 69 69 67:2 65 65 64 64 62 62 60:2 67 67 65 65 64 64 62:2 67 67 65 65 64 64 62:2 60 60 67 67 69 69 67:2 65 65 64 64 62 62 60:2') },
  { id: 'joy', title: '환희의 송가', by: '베토벤', bpm: 110, notes: t('64 64 65 67 67 65 64 62 60 60 62 64 64:1.5 62:0.5 62:2 64 64 65 67 67 65 64 62 60 60 62 64 62:1.5 60:0.5 60:2') },
  { id: 'bday', title: '생일 축하 가락', by: '힐 자매', bpm: 100, notes: t('67:0.75 67:0.25 69 67 72 71:2 67:0.75 67:0.25 69 67 74 72:2 67:0.75 67:0.25 79 76 72 71 69:2 77:0.75 77:0.25 76 72 74 72:2') },
];

/** 악보 한 음 동안 들어온 음들로 맞았는지: 소리 낸 시간의 절반 이상이 반음 1개 안 */
export function noteHit(target: number, heard: number[]) {
  const sung = heard.filter((m) => m > 0); if (sung.length < Math.max(2, heard.length * 0.3)) return false;
  return sung.filter((m) => classDist(m, target) <= 1).length >= sung.length / 2;
}
/** 자유롭게 부르기 점수: 낸 소리가 반음 자리에 얼마나 또렷이 앉는지(재미용) */
export function freeScore(heard: number[]) {
  const sung = heard.filter((m) => m > 0); if (sung.length < 20) return 0;
  const near = sung.reduce((s, m) => s + (1 - 2 * Math.abs(m - Math.round(m))), 0) / sung.length; // 1=반음 정중앙, 0=반음 사이
  return Math.round(Math.min(100, Math.max(0, (near - 0.3) / 0.6 * 100)));
}
export const TITLES: [number, string][] = [[100, '득음하셨습니다'], [90, '동네 가수왕'], [80, '회식 에이스'], [70, '샤워실 스타'], [50, '용기는 만점'], [0, '마이크가 놀랐어요']];
export const titleOf = (score: number) => TITLES.find(([s]) => score >= s)![1];
