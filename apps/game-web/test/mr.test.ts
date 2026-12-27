import test from 'node:test';
import assert from 'node:assert/strict';
import { MR_SONGS } from '../src/talk/app/mr-songs.ts';
import { build, chordOf, midiName, readLrc, shapeOf, staffOf } from '../src/talk/app/mr.ts';
import { lineAt, Score } from '../src/talk/app/karaoke.ts';

test('처음 곡: 음마다 노랫말이 하나씩 있고 화음이 노래 끝까지 이어진다', () => {
  assert.ok(MR_SONGS.length >= 10); assert.equal(new Set(MR_SONGS.map((s) => s.id)).size, MR_SONGS.length);
  for (const s of MR_SONGS) {
    for (const [n, w] of s.lines) assert.equal(n.split(' ').length, w.split(' ').length, `${s.id}: ${w}`);
    const p = build(s); assert.ok(p.chords.at(-1)!.end >= p.end - 0.01, `${s.id} 화음이 모자람`); assert.ok(p.sheet.notes.every((x) => x.midi >= 55 && x.midi <= 80 && x.end > x.at), s.id);
    const bars = (p.end - p.first) / p.beat + s.pick; assert.ok(Math.abs(bars / s.beats - Math.round(bars / s.beats)) < 0.01 || s.id === 'joy', `${s.id} 마디가 맞지 않음 ${bars}`);
  }
});
test('조옮김과 빠르기, 정확히 부르면 100점', () => {
  const s = MR_SONGS[0]!, a = build(s), b = build(s, 2, 2); assert.equal(b.sheet.notes[0]!.midi, a.sheet.notes[0]!.midi + 2); assert.ok(Math.abs(b.end * 2 - a.end) < 0.01); assert.equal(b.chords[0]!.tones[0], (a.chords[0]!.tones[0]! + 2) % 12);
  const run = (off: number) => { const sc = new Score(); for (let t = 0; t < a.end; t += 0.05) { const n = a.sheet.notes.find((x) => t >= x.at && t < x.end); sc.add(a.sheet, t, n ? n.midi + off : 0); } return sc.value; };
  assert.equal(run(0), 100); assert.equal(run(-12), 100); assert.equal(run(3), 0);
  assert.equal(lineAt(a.sheet, a.first + 0.1)[0]!.notes.map((n) => n.word).join('').trim(), '아리랑 아리랑 아라리요');
});
test('음이름·화음·오선지 자리', () => {
  assert.equal(midiName('Bb4'), 70); assert.deepEqual(chordOf('Am'), [9, 0, 4]); assert.deepEqual(chordOf('Bb'), [10, 2, 5]);
  assert.deepEqual(staffOf(64), { step: 0, mark: '' }); assert.deepEqual(staffOf(60), { step: -2, mark: '' }); assert.deepEqual(staffOf(70), { step: 4, mark: '♭' });
  assert.deepEqual(shapeOf(1.5), { kind: 4, dot: true }); assert.deepEqual(shapeOf(0.5), { kind: 8, dot: false }); assert.deepEqual(shapeOf(2), { kind: 2, dot: false });
});
test('가사 파일(LRC): 여러 시각, 밀림, 빈 줄', () => {
  const s = readLrc('[ti:시험]\n[ar:나]\n[offset:500]\n[00:10.50][00:20.50]첫 줄\n[00:15.00]\n가사 아님')!; assert.equal(s.title, '시험'); assert.deepEqual(s.lines.map((l) => [l.at, l.end]), [[10, 14.5], [20, 26]]); assert.equal(s.notes.map((n) => n.word).join('').slice(0, 3), '첫 줄');
  assert.equal(readLrc('그냥 글'), null); assert.ok(s.notes.every((n) => n.free));
});
