import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classDist, freeScore, midiOf, noteHit, pitchOf, SONGS, titleOf } from '../src/games/sing-rules.ts';

const tone = (hz: number, rate = 44100, n = 2048) => Float32Array.from({ length: n }, (_, i) => 0.3 * Math.sin(2 * Math.PI * hz * i / rate) + 0.1 * Math.sin(4 * Math.PI * hz * i / rate));
test('노래 점수: 음 높이 찾기, 악보 맞추기, 칭호', () => {
  for (const hz of [110, 220, 261.63, 440, 660]) assert.ok(Math.abs(midiOf(pitchOf(tone(hz), 44100)) - midiOf(hz)) < 0.3, String(hz));
  assert.equal(pitchOf(new Float32Array(2048), 44100), 0);
  assert.equal(classDist(60, 72), 0); assert.equal(classDist(60, 71), 1);
  assert.equal(noteHit(60, [48, 48.2, 60.3, 0]), true); assert.equal(noteHit(60, [66, 66, 66]), false); assert.equal(noteHit(60, [0, 0, 0, 60]), false);
  assert.equal(freeScore(Array(30).fill(60)), 100); assert.equal(freeScore(Array(30).fill(60.5)), 0);
  assert.equal(titleOf(100), '득음하셨습니다'); assert.equal(titleOf(75), '샤워실 스타'); assert.equal(titleOf(3), '마이크가 놀랐어요');
  for (const s of SONGS) assert.ok(s.notes.every(([m, d]) => m > 40 && m < 90 && d > 0), s.id);
});
