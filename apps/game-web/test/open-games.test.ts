import test from 'node:test';
import assert from 'node:assert/strict';
import { gameVersion } from '../scripts/open-games/version.mjs';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { LIST } from '../src/games/open-list.ts';
import { gamesEn } from '../src/talk/i18n/games-en.ts';
import { shopEn } from '../src/talk/i18n/shop-en.ts';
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
test('공개 게임 설치: 웹 서버가 막거나 실행하는 파일이 없고, 고치면 주소의 판 번호가 바뀌며, 미리 받지 않는다', () => {
  // 허용한 종류만 둔다. .md·.sh·.zip·점 파일은 웹 서버가 막아 설치가 멈추고(deploy/talk/talk-web.htaccess), .js·.css·.wasm은 1년 저장된다
  for (const f of readdirSync(dir, { withFileTypes: true })) assert.ok(f.isFile() && /^og[a-z0-9]+\.(html|webp|txt)$/.test(f.name), `둘 수 없는 파일 ${f.name}`);
  for (const g of LIST) assert.equal(g.v, gameVersion(readFileSync(new URL(`${g.id}.html`, dir)), readFileSync(new URL(`${g.id}.webp`, dir))), `${g.id}: list.mjs를 다시 돌리세요`);
  const app = readFileSync(new URL('../src/games/open.ts', import.meta.url), 'utf8'); for (const m of app.matchAll(/`open-games\/[^`]*\.(?:html|webp)[^`]*`/g)) assert.ok(m[0].includes('?v=${g.v}'), m[0]);
  assert.ok(!readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8').includes('open-games'));
});

test('공개 게임 캐시 버전은 줄바꿈에는 같고 실제 내용·그림 변경에는 달라진다', () => {
  const image = Buffer.from([1, 2, 3]), v = gameVersion('a\nb', image);
  assert.equal(v, gameVersion('a\r\nb', image));
  assert.notEqual(v, gameVersion('a\r\r\nb', image)); // 원본의 추가 CR까지 지우지 않는다
  assert.notEqual(v, gameVersion('a\nc', image));
  assert.notEqual(v, gameVersion('a\nb', Buffer.from([1, 2, 4])));
});
test('공개 게임 기록: 글자 값만, 정한 크기까지만 받는다', () => {
  assert.equal(cleanSave({ a: '1' }), '{"a":"1"}'); for (const bad of [null, [], 'x', { a: 1 }, { a: 'x'.repeat(SAVE_MAX) }]) assert.equal(cleanSave(bad), null);
  assert.deepEqual(parseSave('{"a":"1"}'), { a: '1' }); assert.deepEqual(parseSave('깨진 글'), {}); assert.deepEqual(parseSave(null), {});
});
test('공개 게임 번역: 이름·갈래·설명·방법이 모두 영어로 있고 한글이 남지 않는다', () => {
  const en: Record<string, string> = { ...shopEn, ...gamesEn };
  for (const g of LIST) for (const t of [g.name, g.tag, g.desc, ...g.how]) assert.ok(en[t] && !/[가-힣]/.test(en[t]!), `${g.id}: ${t}`);
});
test('앱의 보안 설정이 앱 안 게임 칸을 막지 않는다', () => { // 2026-12-24 유튜브를 넣으면서 'self'가 빠져 공개 게임이 모두 막혔다
  const frame = /frame-src ([^;"]+)/.exec(readFileSync(new URL('../index.html', import.meta.url), 'utf8'))?.[1] ?? '';
  assert.ok(frame.split(' ').includes("'self'"), frame);
});
