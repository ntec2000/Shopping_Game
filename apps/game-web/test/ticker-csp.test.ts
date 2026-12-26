import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

test('생성형 스타일시트가 없는 브라우저도 CSP가 허용하는 CSS 파일을 쓴다', () => {
  const text = readFileSync(new URL('../src/news/ticker.ts', import.meta.url), 'utf8');
  const source = ts.createSourceFile('ticker.ts', text, ts.ScriptTarget.Latest, true);
  const fn = source.statements.find((n) => ts.isFunctionDeclaration(n) && n.name?.text === 'styleInto')!;
  const appended: { tag: string; rel?: string; href?: string }[] = [];
  runInNewContext(`${ts.transpile(fn.getText(source))}; styleInto(root)`, {
    sheet: null, CSS: readFileSync(new URL('../src/news/ticker.css', import.meta.url), 'utf8'), CSS_URL: '/assets/ticker.css',
    CSSStyleSheet: class { constructor() { throw new Error('unsupported'); } },
    root: { append: (el: typeof appended[number]) => appended.push(el) }, document: { createElement: (tag: string) => ({ tag }) },
  });
  assert.equal(appended[0]?.tag, 'link'); assert.equal(appended[0]?.rel, 'stylesheet'); assert.equal(appended[0]?.href, '/assets/ticker.css');
  assert.match(text, /import CSS_URL from '\.\/ticker\.css\?url&no-inline'/);
  assert.match(readFileSync(new URL('../index.html', import.meta.url), 'utf8'), /style-src 'self'/);
});
