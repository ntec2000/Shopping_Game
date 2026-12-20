import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('아이디 모양: 화면과 서버가 같은 규칙을 쓴다', () => {
  const web = /isNick = .*?(\/\^.*?\$\/)\.test/.exec(readFileSync(new URL('../src/talk/nick.ts', import.meta.url), 'utf8'))![1]!;
  const php = /preg_match\('(\/\^\[a-z\]\[a-z0-9_\].*?\$\/)D'/.exec(readFileSync(new URL('../../../deploy/talk/talk-api/Handle.php', import.meta.url), 'utf8'))![1]!;
  assert.equal(web, php);
});
