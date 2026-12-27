import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gameSession } from '../src/games/session.ts';

test('한 판 종료는 한 번만 처리하고 마지막 프레임 뒤 타이머·입력을 정리한다', async () => {
  let results = 0, sounds = 0, stops = 0;
  const s = gameSession({} as HTMLElement, () => results++, () => sounds++);
  s.ctx.onDispose(() => stops++);
  s.ctx.sfx('tap'); s.ctx.end(10); s.ctx.end(20); s.ctx.sfx('tap');
  assert.equal(stops, 0); await Promise.resolve(); s.dispose();
  assert.deepEqual([results, sounds, stops], [1, 1, 1]);
});
test('나간 뒤의 결과를 버리고 늦게 등록된 자원도 즉시 정리한다', async () => {
  let results = 0, stops = 0;
  const s = gameSession({} as HTMLElement, () => results++, () => {});
  s.ctx.onDispose(() => { throw new Error('정리 실패'); });
  s.ctx.onDispose(() => stops++);
  s.dispose();
  await Promise.resolve();
  s.ctx.onDispose(() => stops++); s.ctx.end(10);
  assert.equal(results, 0); assert.equal(stops, 2);
});
