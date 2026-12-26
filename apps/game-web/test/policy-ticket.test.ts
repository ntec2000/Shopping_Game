import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

test('정책 저장: 옛 서버에는 그대로, 표를 달라는 새 서버에는 표를 받아 한 번 더', async () => {
  const src = readFileSync(new URL('../src/pages/admin-points.ts', import.meta.url), 'utf8'), body = stripTypeScriptTypes(/export async function savePolicy[\s\S]+?\n}/.exec(src)![0]).replace('export ', '').replace(/, send = \(b\s*\) => [^{]+\{/, ', send) {');
  const save = new Function(`${body}; return savePolicy`)() as (v: object, t: () => Promise<string>, s: (b: object) => Promise<void>) => Promise<void>, sent: object[] = [];
  await save({ a: 1 }, async () => 'T', async (b) => { sent.push(b); }); assert.deepEqual(sent.splice(0), [{ values: { a: 1 } }]);
  await save({ a: 1 }, async () => 'T', async (b) => { sent.push(b); if (sent.length === 1) throw Object.assign(new Error('x'), { code: 'TICKET_REQUIRED' }); }); assert.deepEqual(sent, [{ values: { a: 1 } }, { values: { a: 1 }, ticket: 'T' }]);
  await assert.rejects(save({ a: 1 }, async () => 'T', async () => { throw Object.assign(new Error('x'), { code: 'BAD_POLICY' }); }));
});
