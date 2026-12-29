import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { deferred, FakeElement, flush } from './fake-dom.ts';

const source = ts.createSourceFile('lounge.ts', readFileSync(new URL('../src/pages/lounge.ts', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
const fn = source.statements.find((n) => ts.isFunctionDeclaration(n) && n.name?.text === 'loungePage')!;
const js = ts.transpile(fn.getText(source).replace(/^export /, '').replace("import('./play.ts')", 'loadPoint()'), { target: ts.ScriptTarget.ES2022 });
test('게임 목록을 떠난 뒤 도착한 포인트 탭 모듈은 화면을 시작하지 않는다', async () => {
  for (const reject of [false, true]) {
    const wait = deferred<unknown>(); let started = 0;
    const page = runInNewContext(`${js}; loungePage()`, {
      location: { hash: '#/play?tab=point' }, URLSearchParams, CATS: [['point', '포인트']], TALK: true,
      h: (tag: string, _: unknown, ...children: unknown[]) => { const el = new FakeElement(tag); el.append(...children); return el; },
      recentGames: () => [], talkTop: () => [], playTop: () => null, ALL: [], WORLD: [], G3D: [], loadPoint: () => wait.promise,
    });
    page.dispose();
    if (reject) wait.reject(new Error('offline')); else wait.resolve({ playHubPage: () => { started++; return { el: {} }; } });
    await flush(); assert.equal(started, 0);
  }
});
