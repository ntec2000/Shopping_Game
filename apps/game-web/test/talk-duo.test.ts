// PC의 톡 두 칸: 톡 주소만 스스로 바꾸고, 나머지 주소는 main.ts가 새 화면을 연다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('톡 두 칸은 넓은 화면에서만, 화면 폭이 바뀌면 다시 연다', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8'), duo = readFileSync(new URL('../src/talk/duo.ts', import.meta.url), 'utf8');
  assert.match(main, /wide\.matches && \(rm \|\| route === '#\/talk'\)/); assert.match(main, /wide\.matches && current\?\.swap/); assert.match(main, /wide\.onchange/);
  const re = new RegExp(/const m = \/(.+)\/\.exec\(hash\)/.exec(duo)![1]!);
  assert.equal(re.exec('#/talk/r/!abc%3Aserver.kr')?.[1], '!abc%3Aserver.kr');
  for (const x of ['#/talk/r/', '#/friends', '#/talk-admin', '#/talk/r/a/b']) assert.equal(re.exec(x), null, x);
});
