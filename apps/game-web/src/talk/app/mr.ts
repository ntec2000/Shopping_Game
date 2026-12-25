/** 악보로 부르기(화면 없음, 시험: test/mr.test.ts): 곡 자료를 음표·화음으로 풀고, 가사 파일(LRC)을 읽고, 오선지 자리를 셈한다 */
import type { Note, Sheet } from './karaoke.ts';
import type { MrSong } from './mr-songs.ts';

const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** 'Bb4' => 70 */
export const midiName = (n: string) => { const m = /^([A-G])([b#]?)(\d)$/.exec(n)!; return STEP[m[1]!]! + (m[2] === 'b' ? -1 : m[2] === '#' ? 1 : 0) + 12 * (Number(m[3]) + 1); };
/** 'Am' => [9,0,4] (도=0) */
export const chordOf = (c: string) => { const m = /^([A-G][b#]?)(m?)(7?)$/.exec(c)!, r = midiName(`${m[1]}0`) % 12; return [0, m[2] ? 3 : 4, 7, ...(m[3] ? [10] : [])].map((x) => (r + x) % 12); };

export interface Play { sheet: Sheet; chords: { at: number; end: number; tones: number[] }[]; beat: number; first: number; end: number }
/** key: 반음 단위 조옮김, speed: 1이 제 빠르기. 노래 앞에 한 마디를 비워 박자를 센다. first: 첫 마디 줄이 시작하는 때 */
export function build(s: MrSong, key = 0, speed = 1): Play {
  const beat = 60 / (s.bpm * speed), lead = s.beats * beat; let at = lead; const notes: Note[] = [], lines: Sheet['lines'] = [];
  for (const [ns, ws] of s.lines) {
    const w = ws.split(' '), cur = ns.split(' ').map((x, i): Note => {
      const [n, d] = x.split(':'), len = Number(d ?? 1) * beat, t = w[i]!, word = t === '~' ? '' : t.endsWith('-') ? t.slice(0, -1) : `${t} `, note = { at, end: at + len, midi: midiName(n!) + key, word, free: false }; at += len; return note; });
    notes.push(...cur); lines.push({ at: cur[0]!.at, end: cur.at(-1)!.end, notes: cur });
  }
  const first = lead + s.pick * beat, chords = s.chords.split(' ').map((c, i) => ({ at: first + i * s.chordBeats * beat, end: first + (i + 1) * s.chordBeats * beat, tones: chordOf(c).map((x) => (x + key + 24) % 12) })).filter((c) => c.at < at - 0.01);
  return { sheet: { title: s.title, artist: s.by, notes, lines }, chords, beat, first, end: at };
}

/** 가사 파일(LRC): 줄마다 시각과 노랫말. 음 높이가 없어 가사만 따라가고 점수는 목소리로만 낸다 */
export function readLrc(text: string): Sheet | null {
  if (text.length > 400_000) return null; const rows: [number, string][] = [], head = (k: string) => (new RegExp(`^\\[${k}:([^\\]]*)\\]`, 'im').exec(text)?.[1] ?? '').trim().slice(0, 80);
  const shift = Number(head('offset')) / 1000 || 0;
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const tags = [...raw.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)], words = raw.replace(/\[[^\]]*\]|<[^>]*>/g, '').trim();
    for (const t of tags) rows.push([Math.max(0, Number(t[1]) * 60 + Number(t[2]!.replace(':', '.')) - shift), words.slice(0, 200)]); if (rows.length > 2000) return null;
  }
  rows.sort((a, b) => a[0] - b[0]); const lines: Sheet['lines'] = [];
  rows.forEach(([at, words], i) => {
    if (!words) return; const end = Math.min(at + 12, Math.max(at + 0.5, rows[i + 1]?.[0] ?? at + 6)), part = [...words], len = (end - at) / part.length;
    lines.push({ at, end, notes: part.map((word, j) => ({ at: at + j * len, end: at + (j + 1) * len, midi: 60, word, free: true })) });
  });
  return lines.length ? { title: head('ti'), artist: head('ar'), notes: lines.flatMap((l) => l.notes), lines } : null;
}

/** 오선지 자리: 맨 아랫줄(미)이 0, 한 칸 위로 1씩. 검은 건반은 올림표, 라#·레#은 내림표로 */
export function staffOf(midi: number): { step: number; mark: '' | '♯' | '♭' } {
  const pc = ((midi % 12) + 12) % 12, oct = Math.floor(midi / 12) - 1, [n, mark] = ([[0, ''], [0, '♯'], [1, ''], [2, '♭'], [2, ''], [3, ''], [3, '♯'], [4, ''], [4, '♯'], [5, ''], [6, '♭'], [6, '']] as const)[pc]!;
  return { step: oct * 7 + n - 30, mark };
}
/** 음표 모양: 온음표·2분·4분·8분. dot은 점음표 */
export const shapeOf = (beats: number) => { const b = Math.round(beats * 4) / 4; return { kind: b >= 4 ? 1 : b >= 2 ? 2 : b >= 1 ? 4 : 8, dot: b === 3 || b === 1.5 || b === 0.75 }; };
