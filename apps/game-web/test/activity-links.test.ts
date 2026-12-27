import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MISSIONS } from '../src/extras/extras.ts';
import { ACTS } from '../src/talk/earn-data.ts';
import { rowOf } from '../src/pages/rank-guide-data.ts';

test('선물·표정 놀이·중고 활동 안내는 등록된 해당 화면으로 간다', () => {
  assert.equal(MISSIONS.gift![1], '#/roulette');
  assert.equal(rowOf('evt.play')?.[1], '#/face-play');
  assert.equal(ACTS.market[1], '#/market-talk');
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  assert.match(main, /case '#\/roulette'/); assert.match(main, /case '#\/face-play'/);
  assert.ok(main.includes("x.marketTalkPage(id)"));
});
