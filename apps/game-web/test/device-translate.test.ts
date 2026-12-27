import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canTranslateHere, translateHere } from '../src/talk/device-translate.ts';

// 기기 안 번역기(Chrome Translator API) 흉내: 없으면 null, 안 되는 쌍이면 null, 되면 그 기기 안에서 번역
test('device translate uses only the browser translator', async () => {
  const g = globalThis as { Translator?: unknown };
  assert.equal(canTranslateHere(), false);
  assert.equal(await translateHere('안녕', 'ko', 'en'), null);
  let made = 0;
  g.Translator = {
    availability: async (o: { sourceLanguage: string }) => (o.sourceLanguage === 'xx' ? 'unavailable' : 'downloadable'),
    create: async (o: { targetLanguage: string; monitor?: (m: EventTarget) => void }) => { made++; const t = new EventTarget(); o.monitor?.(t); t.dispatchEvent(Object.assign(new Event('downloadprogress'), { loaded: 0.5 })); return { translate: async (s: string) => `${o.targetLanguage}:${s}` }; },
  };
  let seen = 0;
  assert.equal(canTranslateHere(), true);
  assert.equal(await translateHere('안녕', 'ko', 'en', (k) => { seen = k; }), 'en:안녕');
  assert.equal(seen, 0.5);
  assert.equal(await translateHere('잘 가', 'ko', 'en'), 'en:잘 가');
  assert.equal(made, 1); // 같은 언어 쌍은 번역기를 한 번만 만든다
  assert.equal(await translateHere('x', 'xx', 'en'), null);
  assert.equal(await translateHere('x', 'en', 'en'), null);
  delete g.Translator;
});
