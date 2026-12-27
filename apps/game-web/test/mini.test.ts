import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { create, MINI_IDS, replay, type Log, type MiniId } from '../src/games/mini/rules.ts';
import { bot } from './mini-bot.ts';
import { miniMock } from '../src/api/mini-mock.ts';

const raw = JSON.parse(readFileSync(new URL('../../../data/mini-cases.json', import.meta.url), 'utf8')) as unknown;
const cases = (Array.isArray(raw) ? raw : (raw as { cases: unknown[] }).cases) as { id: MiniId; seed: number; log: Log; end: number; score: number; passed: boolean }[];

test('서버와 같이 쓰는 40판: 기록을 다시 돌리면 같은 점수', () => {
  assert.equal(cases.length, 40);
  for (const c of cases) { const s = replay(c.id, c.seed, c.log, c.end); assert.ok(s, `${c.id} ${c.seed}`); assert.equal(s.score, c.score); assert.equal(s.passed(), c.passed); }
});
test('기록을 고치면 받지 않는다', () => {
  const c = cases.find((x) => x.id === 'pmtiles' && x.passed)!;
  assert.equal(replay(c.id, c.seed, [[1, 101], ...c.log], c.end), null);
  assert.equal(replay(c.id, c.seed, c.log.slice(0, -1), c.end)?.passed(), false); // 마지막 짝을 빼면 통과가 아니다
});
test('같은 씨앗은 같은 판, 처음부터 끝난 판은 없다', () => {
  for (const id of MINI_IDS) { assert.deepEqual(create(id, 77), create(id, 77)); for (let s = 1; s < 60; s++) assert.equal(create(id, s * 7919).over, false); }
});
test('개발용 서버: 시작 없이 끝내기·두 번 끝내기는 안 되고, 통과하면 포인트', () => {
  const paid = new Set<string>(), o = { day: 'd', points: () => paid.size, has: (k: string) => paid.has(k), credit: (a: number, _r: string, k: string) => { paid.add(k); return a; } };
  assert.throws(() => miniMock('/v1/activity/mini-finish', { game: 'pmpop', log: [], end: 1 }, o));
  const { seed } = miniMock('/v1/activity/mini-start', { game: 'pmjuice' }, o) as { seed: number }, r = bot(create('pmjuice', seed), 1), b = { game: 'pmjuice', log: r.log, end: r.end };
  assert.equal((miniMock('/v1/activity/mini-finish', b, o) as { credited: number }).credited, 30);
  assert.throws(() => miniMock('/v1/activity/mini-finish', b, o));
});
