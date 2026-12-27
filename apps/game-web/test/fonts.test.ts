// 앱 글꼴은 Pretendard 하나(ui/font.ts, styles.css --font). 다른 글꼴을 적으면 실패. 이모티콘 그림 글꼴만 예외
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const q = join(dir, f); return statSync(q).isDirectory() ? files(q) : [q]; });
const OK_CSS = /^(var\(--(font|display)\)|inherit)$/;
test('글꼴은 Pretendard 하나', () => {
  const bad: string[] = [];
  for (const f of files(fileURLToPath(new URL('../src', import.meta.url)))) {
    const s = readFileSync(f, 'utf8');
    if (f.endsWith('.css')) {
      for (const m of s.matchAll(/(?<![-\w])font-family:\s*([^;}]+)/g)) if (!OK_CSS.test(m[1]!.trim())) bad.push(`${f}: ${m[0]}`);
      for (const m of s.matchAll(/(?<![-\w])font:\s*([^;}]+)/g)) if (!/var\(--(font|display)\)|^inherit$/.test(m[1]!.trim())) bad.push(`${f}: ${m[0]}`);
      if (/@font-face/.test(s)) bad.push(`${f}: @font-face`);
      for (const m of s.matchAll(/font-weight:\s*(\d+)/g)) if (!['400', '600', '700', '800'].includes(m[1]!)) bad.push(`${f}: ${m[0]} (굵기는 400·600·700·800만)`);
      for (const m of s.matchAll(/--(font|display):\s*([^;]+)/g)) if (!/^'Pretendard Variable'|^var\(--font\)/.test(m[2]!.trim())) bad.push(`${f}: ${m[0]}`);
    } else if (f.endsWith('.ts') && !f.endsWith('font.ts')) {
      for (const m of s.matchAll(/\.font\s*=\s*([^;]+)/g)) if (!/APP_FONT|LETTER_FONTS|LETTER_FACES|\bFONT\b|Emoji/.test(m[1]!)) bad.push(`${f}: ${m[0].slice(0, 80)}`);
      for (const m of s.matchAll(/font-?[fF]amily\s*[=:]\s*([^;,>]+)/g)) if (!/APP_FONT|LETTER_FACES|var\(--font\)|inherit/.test(m[1]!)) bad.push(`${f}: ${m[0].slice(0, 80)}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('글 꾸미기 글꼴: 네 가지, 이 서버 파일만, OFL 원문 함께', () => {
  const dir = fileURLToPath(new URL('../public/post-fonts', import.meta.url)), css = readFileSync(join(dir, 'fonts.css'), 'utf8');
  for (const k of ['gowun', 'myeongjo', 'jua', 'pen']) { assert.ok(css.includes(`.pf-${k} {`), k); assert.match(readFileSync(join(dir, `OFL-${k}.txt`), 'utf8'), /SIL Open Font License, Version 1\.1/); }
  const urls = [...css.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1]!);
  assert.ok(urls.length > 100 && urls.every((u) => /^\.\/[a-z-]+-(\d+|latin|latin-ext|vietnamese)-400-normal\.woff2$/.test(u)), '바깥 주소나 다른 파일을 부르지 않음');
  const files = new Set(readdirSync(dir)); assert.ok(urls.every((u) => files.has(u.slice(2))), '부르는 파일이 모두 있음');
});
