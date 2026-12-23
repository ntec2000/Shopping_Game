import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { LIST } from '../src/games/open-list.ts';
import { cleanSave, parseSave, SAVE_MAX } from '../src/games/open-save.ts';

const dir = new URL('../public/open-games/', import.meta.url), read = (f: string) => readFileSync(new URL(f, dir), 'utf8');
const src = JSON.parse(readFileSync(new URL('../scripts/open-games/games.json', import.meta.url), 'utf8')) as { id: string; license: string; repo: string; commit: string }[];

test('공개 게임: 목록과 파일이 서로 맞고 이름과 id가 겹치지 않음', () => {
  assert.equal(new Set(LIST.map((g) => g.id)).size, LIST.length); assert.equal(new Set(LIST.map((g) => g.name)).size, LIST.length);
  for (const g of LIST) { assert.match(g.id, /^og[a-z0-9]{2,38}$/); assert.ok(g.how.length >= 2, g.id); for (const e of ['html', 'webp', 'txt']) assert.ok(existsSync(new URL(`${g.id}.${e}`, dir)), `${g.id}.${e}`); }
  const ids = new Set(LIST.map((g) => g.id)); for (const f of readdirSync(dir)) assert.ok(ids.has(f.split('.')[0]!), `목록에 없는 파일 ${f}`);
});
test('공개 게임: 상업 사용이 되는 라이선스만, 원작 글이 함께 있음', () => {
  for (const g of LIST) { const s = src.find((x) => x.id === g.id)!; assert.match(s.license, /^(MIT|Apache-2\.0|BSD-[23]-Clause|ISC|CC0-1\.0|Unlicense|Zlib)$/, g.id); assert.match(s.commit, /^[0-9a-f]{40}$/); assert.ok(read(`${g.id}.txt`).includes(`https://github.com/${s.repo}`), g.id); }
});
test('공개 게임: 파일마다 바깥 연결을 막는 CSP가 맨 앞에 있고, 앱과 떨어진 칸에서만 돈다', () => {
  for (const g of LIST) {
    const t = read(`${g.id}.html`), csp = t.indexOf('http-equiv="Content-Security-Policy"'); assert.ok(csp > 0 && csp < t.indexOf('<script'), g.id);
    const rule = /Content-Security-Policy" content="([^"]+)"/.exec(t)![1]!; assert.ok(rule.startsWith("default-src 'none'") && rule.includes('connect-src data: blob:;') && !/https?:|\*/.test(rule), g.id);
  }
  const app = readFileSync(new URL('../src/games/open.ts', import.meta.url), 'utf8'); assert.ok(app.includes("sandbox: 'allow-scripts'") && !app.includes("allow-same-origin'"));
});
test('공개 게임 기록: 글자 값만, 정한 크기까지만 받는다', () => {
  assert.equal(cleanSave({ a: '1' }), '{"a":"1"}'); for (const bad of [null, [], 'x', { a: 1 }, { a: 'x'.repeat(SAVE_MAX) }]) assert.equal(cleanSave(bad), null);
  assert.deepEqual(parseSave('{"a":"1"}'), { a: '1' }); assert.deepEqual(parseSave('깨진 글'), {}); assert.deepEqual(parseSave(null), {});
});
