import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buzz, canBuzz, playVoice, ring, RINGS, setBuzz, setNameOn, setRing, setVoice, voiceOn } from '../src/talk/voice.ts';

test('까까바 음성 미리 듣기, 중복 방지, 음소거와 재생 제한', async () => {
  let calls = 0, blocked = false; let made: { src: string } | undefined;
  class Clip {
    constructor(url: string) { assert.equal(url, './kkakkaba-notice-voice.mp3'); made = this; }
    src = '';
    async play() { calls++; if (blocked) throw new Error('denied'); }
    pause() {}
  }
  Object.assign(globalThis, { Audio: Clip });
  try {
    for (const [, file] of Object.values(RINGS)) assert.ok(readFileSync(new URL(`../public/${file}`, import.meta.url)).length > 5000);
    assert.ok(voiceOn());
    assert.ok(await playVoice());
    assert.equal(await playVoice(), false);
    setVoice(false);
    assert.equal(await playVoice(), false);
    assert.ok(await playVoice(true));
    assert.equal(voiceOn(), false);
    setVoice(true);
    blocked = true;
    assert.equal(await playVoice(true), false);
    blocked = false;
    assert.ok(await playVoice());
    assert.equal(calls, 4);
    setRing('notice'); assert.equal(made?.src, './kkakkaba-notice.mp3', '고른 소리로 바꾼다'); setRing('both'); assert.equal(ring(), 'both');
  } finally { Reflect.deleteProperty(globalThis, 'Audio'); }
});

test('새 메시지 진동: 끄면 울리지 않고, 연달아 와도 한 번, 지원하지 않으면 조용히 넘어간다', () => {
  let calls = 0; const had = Object.getOwnPropertyDescriptor(navigator, 'vibrate');
  assert.equal(canBuzz(), false); assert.equal(buzz(true), false);
  Object.defineProperty(navigator, 'vibrate', { configurable: true, value: () => { calls++; return true; } });
  try {
    assert.ok(buzz()); assert.equal(buzz(), false); setBuzz(false); assert.equal(buzz(), false); assert.ok(buzz(true)); assert.equal(calls, 2);
  } finally { setBuzz(true); had ? Object.defineProperty(navigator, 'vibrate', had) : Reflect.deleteProperty(navigator, 'vibrate'); }
});

test('보낸 사람 이름: 켠 사람만, 기기 안 목소리로만 읽고, 없으면 까까바 음성으로 알린다', async () => {
  const said: string[] = []; let clips = 0, local = false;
  Object.assign(globalThis, { Audio: class { async play() { clips++; } pause() {} }, SpeechSynthesisUtterance: class { text: string; constructor(t: string) { this.text = t; } },
    speechSynthesis: { speaking: false, getVoices: () => [{ lang: 'ko-KR', localService: local }], speak: (u: { text: string }) => { said.push(u.text); } } });
  try {
    await playVoice(true, '지유'); assert.deepEqual(said, []);
    setNameOn(true); await playVoice(true, '지유'); assert.deepEqual(said, [], '바깥 회사의 목소리로는 이름을 보내지 않는다');
    local = true; await playVoice(true, '지유'); assert.deepEqual(said, ['지유님의 새 메시지']);
    await playVoice(true, ''); assert.equal(said.length, 1, '잠근 방은 이름을 읽지 않는다');
  } finally { setNameOn(false); for (const k of ['Audio', 'speechSynthesis', 'SpeechSynthesisUtterance']) Reflect.deleteProperty(globalThis, k); }
});
