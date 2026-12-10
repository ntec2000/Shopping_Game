import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memoryLayout, shootSchedule, tierPoints, validHits } from '../src/api/minigames.ts';
import catalog from '../../../data/catalog.json' with { type: 'json' };

const stores = catalog.stores;

test('카드 배치: 쌍마다 2장, 고른 매장 상품 우선', () => {
  for (const pairs of [6, 8, 10]) {
    const l = memoryLayout(stores, 's01', pairs);
    assert.equal(l.length, pairs * 2);
    const counts = Object.values(l.reduce<Record<string, number>>((m, id) => ((m[id] = (m[id] ?? 0) + 1), m), {}));
    assert.ok(counts.every((c) => c === 2));
    assert.ok(['s01-1', 's01-2', 's01-3', 's01-4'].every((id) => l.includes(id)));
  }
});

test('슈팅 명중 검증: 중복·없는 표적·시간창 밖·미래·너무 빠른 연속은 제외', () => {
  const t = shootSchedule(stores[1]!, 40, 30_000, 4200);
  const ok = { t: 0, at: t[0]!.spawnMs + 10 };
  const hits = [ok, { ...ok }, { t: 99, at: 100 }, { t: 1, at: t[1]!.spawnMs - 1 }, { t: 2, at: 40_000 }, { t: 3, at: ok.at + 5 }];
  const v = validHits(t, hits, 31_000, 90);
  assert.deepEqual(v.map((x) => x.t), [0]);
});

test('단계 보상', () => {
  const tiers = [[30, 15], [20, 10], [10, 5]] as const;
  assert.equal(tierPoints(9, tiers), 0);
  assert.equal(tierPoints(10, tiers), 5);
  assert.equal(tierPoints(29, tiers), 10);
  assert.equal(tierPoints(40, tiers), 15);
});

test('퀴즈 보기: 4개, 정답 포함, 서로 다름', async () => {
  const { quizChoices } = await import('../src/api/minigames.ts');
  for (const p of [2800, 4500, 189000, 9900]) {
    const c = quizChoices(p);
    assert.equal(c.length, 4); assert.ok(c.includes(p)); assert.equal(new Set(c).size, 4);
  }
});
