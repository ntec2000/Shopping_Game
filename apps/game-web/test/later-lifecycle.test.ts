import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { deferred, flush } from './fake-dom.ts';

const source = ts.createSourceFile('later.ts', readFileSync(new URL('../src/pages/later.ts', import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true);
const fn = source.statements.find((n) => ts.isFunctionDeclaration(n) && n.name?.text === 'laterPage')!;
const js = ts.transpile(fn.getText(source).replace(/^export /, ''), { target: ts.ScriptTarget.ES2022 });
function mount(queue: () => Promise<unknown[]>) {
  const paints: unknown[][] = [], timers = new Map<number, () => void>(), errors: string[] = [];
  let seq = 0, disposed = 0; const client = { supportsSchedule: async () => true, rooms: new Map() };
  const page = runInNewContext(`${js}; laterPage()`, {
    h: (tag: string, attrs: object, ...children: unknown[]) => ({ tag, attrs, children }),
    set: (_: unknown, ...children: unknown[]) => paints.push(children), queue, client,
    talkPage: (_: string, draw: (c: unknown) => unknown) => ({ el: draw(client), dispose: () => disposed++ }),
    window: { setTimeout: (f: () => void) => { timers.set(++seq, f); return seq; } }, clearTimeout: (id: number) => timers.delete(id),
    icPlus: '', iconBtn: (_: unknown, __: unknown, run: () => void) => run,
    CARD: 'card', kindOf: () => '', placeOf: () => '', whenText: () => '', raw: (s: string) => s, tr: (s: string) => s,
    actBtn: () => ({}), message: (e: Error) => e.message, toast: (s: string) => errors.push(s),
    writeLater: async () => { throw new Error('offline'); },
  });
  return { page, paints, timers, errors, disposed: () => disposed };
}
test('예약함 종료 뒤의 응답은 화면과 새 타이머를 만들지 않는다', async () => {
  const wait = deferred<unknown[]>(), m = mount(() => wait.promise);
  await flush(); m.page.dispose(); wait.resolve([{ by: 'server', at: Date.now() + 10000 }]); await flush();
  assert.equal(m.paints.length, 1); assert.equal(m.timers.size, 0); assert.equal(m.disposed(), 1);
});
test('예약함의 기존 타이머를 정리하고 새 예약 버튼의 실패를 처리한다', async () => {
  const m = mount(async () => [{ by: 'server', at: Date.now() + 10000, room: '!r', content: {} }]);
  await flush(); assert.equal(m.timers.size, 1);
  m.page.tools[0](); await flush(); assert.deepEqual(m.errors, ['offline']);
  m.page.dispose(); assert.equal(m.timers.size, 0);
});

test('예약 설정을 기다리다 나가면 작성 창을 늦게 열지 않는다', async () => {
  const fn = source.statements.find((n) => ts.isFunctionDeclaration(n) && n.name?.text === 'writeLater')!;
  const wait = deferred<number>(); let active = true, touched = 0;
  const result = runInNewContext(`${ts.transpile(fn.getText(source).replace(/^export /, ''), { target: ts.ScriptTarget.ES2022 })}; writeLater(c, o)`, {
    c: { scheduleLimit: () => wait.promise }, o: { active: () => active },
    h: () => { touched++; throw new Error('종료 뒤 화면 생성'); },
  });
  active = false; wait.resolve(1000); await result; assert.equal(touched, 0);
});
