import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { play, replay, type Base, type Move, type Rules } from '../src/games/strat/core.ts';
import { land, LAND, type Land } from '../src/games/strat/land.ts';
import { market, shopPoint } from '../src/games/strat/market.ts';
import { MAPS, war, WAR, hit, reach } from '../src/games/strat/war.ts';
import { ROAD, shadow, SPOTS } from '../src/games/strat/shadow.ts';
import { isle } from '../src/games/strat/isle.ts';
import { search } from '../src/games/strat/think.ts';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ALL = [land, market, war, shadow, isle] as Rules<any>[];
const lcg = (s: number) => () => (s = (s * 48271) % 2147483647) / 2147483647;
const run = <S extends Base>(r: Rules<S>, s: S, looks: number, rnd: () => number): Move => { const g = search(r, r.hide(s, s.turn), looks, rnd); for (;;) { const x = g.next(); if (x.done) return x.value; } };

test('전략 보드: 아무렇게나 두어도 끝나고, 기보를 다시 두면 같은 판이 된다', () => {
  for (const r of ALL) for (let seed = 1; seed <= 40; seed++) {
    const rnd = lcg(seed * 77), log: Move[] = []; let s = r.setup(seed) as Base;
    while (s.win === -1) { const l = r.moves(s); assert.ok(l.length, r.id); const m = l[Math.floor(rnd() * l.length)]!; const before = JSON.stringify(s); const t = r.apply(s, m); assert.equal(JSON.stringify(s), before, `${r.id}: 앞 상태를 고치면 안 된다`); s = t; log.push(m); assert.ok(log.length < 600, r.id); }
    assert.deepEqual(replay(r, seed, log), s, r.id);
    assert.equal(play(r, s, log[0]!), null, '끝난 판에는 못 둔다');
  }
});
test('전략 보드: 없는 수가 섞인 기보는 받지 않는다', () => {
  for (const r of ALL) for (const bad of [[], [99], [-5, 0, 0], [0, 0, 0, 0], [1, 999], [1.5]] as Move[]) assert.equal(replay(r, 7, [bad]), null, `${r.id} ${bad}`);
});
test('전략 보드: 서버(PHP) 시험과 같은 기보', () => {
  const rows = JSON.parse(readFileSync(new URL('./board-plays.json', import.meta.url), 'utf8')) as { game: string; seed: number; moves: Move[]; win: number; score: number[] }[];
  assert.ok(rows.length >= 50);
  for (const x of rows) { const r = ALL.find((v) => v.id === x.game)!, s = replay(r, x.seed, x.moves)!; assert.equal(s.win, x.win); assert.deepEqual(r.score(s), x.score); }
});
test('숨은 정보: 탐정에게 그림자 자리를, 누구에게도 다음 가게와 주사위를 주지 않는다', () => {
  const s = shadow.setup(5); assert.ok(s.ghost >= 0); assert.equal(shadow.hide(s, 0).ghost, -1); assert.ok(!JSON.stringify(shadow.hide(s, 0)).includes(`"ghost":${s.ghost}`)); assert.equal(shadow.hide(s, 1).ghost, s.ghost);
  const m = market.setup(5), v = market.hide(m, 0); assert.notDeepEqual(v.bag, m.bag); assert.deepEqual([...v.bag].sort(), [...m.bag].sort());
  assert.equal(isle.hide(isle.setup(5), 1).rng, 0);
});
test('그림자는 늘 있을 수 있는 곳 안에 있고, 보이는 밤에는 한 곳이다', () => {
  for (let seed = 1; seed < 40; seed++) { const rnd = lcg(seed); let s = shadow.setup(seed); while (s.win === -1) { const l = shadow.moves(s), was = s; s = shadow.apply(s, l[Math.floor(rnd() * l.length)]!); if (s.win === -1) assert.ok(s.seen.includes(s.ghost)); if (was.turn === 1 && [3, 6].includes(was.night)) assert.deepEqual(s.seen, [s.ghost]); } }
});
test('지도: 고지까지 걸어갈 수 있고 두 편이 똑같다, 동네 길은 모두 이어진다', () => {
  for (const m of MAPS) {
    assert.equal(m.length, WAR.n); assert.equal([...m].reverse().join(''), m); assert.equal([...m].filter((c) => c === '*').length, 3);
    const seen = new Set([0]), q = [0]; while (q.length) for (const n of WAR.nb[q.pop()!]!) if (m[n] !== 'w' && !seen.has(n)) { seen.add(n); q.push(n); }
    assert.equal(seen.size, [...m].filter((c) => c !== 'w').length);
  }
  const seen = new Set([0]), q = [0]; while (q.length) for (const n of ROAD[0]![q.pop()!]!) if (!seen.has(n)) { seen.add(n); q.push(n); } assert.equal(seen.size, SPOTS.length);
});
test('영토: 더 약한 상대 깃발만 빼앗고 내 깃발은 1 세진다', () => {
  const s = land.setup(1) as Land, c = 18, [a, b, d] = LAND.nb[c]!; s.own.fill(-1); s.own[a!] = 1; s.val[a!] = 3; s.own[b!] = 1; s.val[b!] = 5; s.own[d!] = 0; s.val[d!] = 9;
  const t = land.apply(s, [c, 5]); assert.deepEqual([t.own[a!], t.own[b!], t.val[d!]], [0, 1, 9]);
});
test('시장: 가게 점수', () => {
  assert.equal(shopPoint([2, 2, -1, 2, -1, -1, -1, -1, -1], 0), 4); assert.equal(shopPoint([3, 3, -1, -1, -1, -1, -1, -1, -1], 0), 1); assert.equal(shopPoint([3, 1, -1, -1, -1, -1, -1, -1, -1], 0), 4);
  assert.equal(shopPoint([0, 1, 2, -1, 1, -1, -1, 4, -1], 1), 2); assert.equal(shopPoint([0, 1, 2, 3, 4, -1, -1, -1, -1], 4), 5);
});
test('워게임: 숲과 지원이 피해를 바꾸고, 물은 못 건넌다', () => {
  const s = war.setup(1); for (let i = 0; i < 5; i++) for (const c of reach(s, i)) assert.notEqual(MAPS[s.map]![c], 'w');
  const at = [...MAPS[s.map]!].findIndex((ch, i) => ch === 'f' && WAR.nb[i]!.length === 6), [x, y] = WAR.nb[at]!; s.u.forEach((u) => { u.hp = 0; }); s.u[0] = { k: 0, hp: 5, at: x! }; s.u[5] = { k: 0, hp: 5, at };
  assert.equal(hit(s, 0, x!, 5), 1); s.u[1] = { k: 1, hp: 4, at: y! }; assert.equal(hit(s, 0, x!, 5), 2);
});
test('컴퓨터는 규칙에 맞게 두고 아무렇게나 두는 상대를 이긴다', () => {
  for (const r of ALL) { let wins = 0; for (let g = 0; g < 4; g++) { const rnd = lcg(g * 31 + 5), me = g % 2; let s = r.setup(g + 1) as Base; while (s.win === -1) { const l = r.moves(s), m = s.turn === me ? run(r, s, 60, rnd) : l[Math.floor(rnd() * l.length)]!; const t = play(r, s, m); assert.ok(t, r.id); s = t; } if (s.win === me) wins++; } assert.ok(wins >= 3, `${r.id}: ${wins}/4`); }
});
