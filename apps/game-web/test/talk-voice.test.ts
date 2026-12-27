import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setVoice, playVoice, voiceOn } from '../src/talk/voice.ts';

test('까까바 음성 미리 듣기, 중복 방지, 음소거와 재생 제한', async () => {
  let calls = 0, blocked = false;
  class Clip {
    constructor(url: string) { assert.equal(url, './kkakkaba-voice.mp3'); }
    async play() { calls++; if (blocked) throw new Error('denied'); }
    pause() {}
  }
  Object.assign(globalThis, { Audio: Clip });
  try {
    assert.ok(readFileSync(new URL('../public/kkakkaba-voice.mp3', import.meta.url)).length > 5000);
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
  } finally { Reflect.deleteProperty(globalThis, 'Audio'); }
});
