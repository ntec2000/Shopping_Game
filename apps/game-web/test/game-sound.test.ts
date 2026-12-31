import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { playLoud } from '../src/ui/loud.ts';

const at = (p: string) => new URL(`../${p}`, import.meta.url), read = (p: string) => fs.readFileSync(at(p), 'utf8');
const words = (s: string) => [...s.matchAll(/'([a-z0-9]+)'/g)].map((m) => m[1]!);

test('효과음 표에 적은 파일이 모두 있고, 쓰지 않는 파일은 없다', () => {
  const src = read('src/ui/sfx-game.ts'), from = src.indexOf('const TAKES'), table = src.slice(from, src.indexOf('\n};', from)), used = new Set([...table.matchAll(/of: \[([^\]]*)\]/g)].flatMap((m) => words(m[1]!)));
  assert.deepEqual([...used].sort(), fs.readdirSync(at('public/sfx')).map((f) => f.replace('.mp3', '')).sort());
});

test('공개 게임 파일의 소리 부분이 모두 shim.js와 같고, 부탁하는 효과음은 앱이 아는 것뿐이다', () => {
  const part = (s: string) => { const a = s.indexOf('  // ── 소리:'), b = s.indexOf('  // ── 글:', a); assert.ok(a > 0 && b > a); return s.slice(a, b); };
  const want = part(read('scripts/open-games/shim.js')), ask = new Set(words(/const ASK = [^\n]*/.exec(read('src/games/open.ts'))![0]));
  const games = JSON.parse(read('scripts/open-games/games.json')) as { id: string; cue?: { tap?: string; keys?: Record<string, string>; on?: [string, string, string][] } }[];
  let cues = 0;
  for (const g of games) {
    const html = read(`public/open-games/${g.id}.html`); assert.equal(part(html), want, g.id);
    assert.equal(html.includes('"cue":{'), !!g.cue, g.id); if (!g.cue) continue; cues++;
    for (const k of [g.cue.tap, ...Object.values(g.cue.keys ?? {}), ...(g.cue.on ?? []).map((x) => x[2])]) if (k) assert.ok(ask.has(k), `${g.id}: ${k}`);
    for (const x of g.cue.on ?? []) assert.ok(['up', 'down', 'text', 'show'].includes(x[1]), g.id);
  }
  assert.ok(cues >= 7);
});

const video = (fail: (muted: boolean) => Error | null) => { const v = { muted: false, tries: [] as boolean[], play: async () => { v.tries.push(v.muted); const e = fail(v.muted); if (e) throw e; } }; return v; };
test('영상은 소리를 켜고 틀고, 브라우저가 막을 때만 소리 없이 다시 튼다', async () => {
  const ok = video(() => null); assert.equal(await playLoud(ok as unknown as HTMLVideoElement, false), false); assert.deepEqual(ok.tries, [false]);
  const no = video((m) => (m ? null : new DOMException('', 'NotAllowedError'))); assert.equal(await playLoud(no as unknown as HTMLVideoElement, false), true); assert.deepEqual(no.tries, [false, true]);
  const gone = video(() => new DOMException('', 'AbortError')); await assert.rejects(playLoud(gone as unknown as HTMLVideoElement, false)); assert.deepEqual(gone.tries, [false]);
  const quiet = video(() => null); assert.equal(await playLoud(quiet as unknown as HTMLVideoElement, true), true);
});
