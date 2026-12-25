// 낚시 대회·라면집·지도 퀴즈 규칙: 씨앗을 고정한 난수로 끝까지 돌려 본다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Fishing, floorAt, LEFT, RIGHT, SEA, SPECIES, TIME } from '../src/games/arc/fish-rules.ts';
import { GUESTS, makeOrders, NOODLE, Ramen, SOUP, WATER } from '../src/games/arc/ramen-rules.ts';
import { draw, km, mapScore, orderScore, PACKS, readPack, ROUND, shown, toLonLat, toXY, type GeoMap } from '../src/games/arc/quiz-rules.ts';

const rng = (seed: number) => () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const DT = 1 / 60, json = (n: string) => JSON.parse(readFileSync(new URL(`../public/quizpack/${n}.json`, import.meta.url), 'utf8')) as unknown;

/** 0.25초 늦게 반응하고, 줄이 팽팽하면 놓는 손 */
function angler(g: Fishing, far: number, deep: number, limit = .72) {
  let lag = 0, idle = 0;
  for (let i = 0; i < 60 * 600 && !g.over; i++) {
    g.step(DT); const bite = g.fish.some((f) => f.mood === 'bite'); lag = bite ? lag + DT : 0;
    if (g.phase === 'idle') g.press(); else if (g.phase === 'power') { if (g.power >= far) g.release(); }
    else if (g.phase === 'sink') { if (g.lure.y >= SEA + (floorAt(g.lure.x) - SEA) * deep) { g.press(); g.release(); } }
    else if (g.phase === 'wait') { idle = g.fish.some((f) => f.mood === 'come' || f.mood === 'nibble' || f.mood === 'bite') ? 0 : idle + DT; if (lag > .25 || idle > 6) { g.press(); idle = 0; } else g.release(); } // 6초 동안 조용하면 다시 던진다
    else if (g.phase === 'fight') { if (g.tension > limit) g.release(); else if (g.tension < limit - .25) g.press(); }
    else if (g.phase === 'show') g.release();
  }
}
test('낚시: 그냥 두면 시간이 다 되어 0점, 꼴찌로 끝난다', () => {
  const g = new Fishing(rng(5)); for (let i = 0; i < 60 * (TIME + 1); i++) g.step(DT); assert.ok(g.over); assert.equal(g.total, 0); assert.equal(g.rank, 5);
});
test('낚시: 찌를 보고 채고 줄을 조절하면 여러 마리를 잡고, 가장 큰 다섯 마리만 더한다', () => {
  const runs = Array.from({ length: 12 }, (_, s) => { const g = new Fishing(rng(s * 911 + 3)); angler(g, [.3, .6, .9][s % 3]!, [.3, .6, .95][s % 4 % 3]!); return g; });
  for (const g of runs) { assert.ok(g.over); assert.ok(g.bag.length >= 3, `${g.bag.length}마리`); assert.equal(g.total, g.bag.map((c) => c.cm).sort((a, b) => b - a).slice(0, 5).reduce((a, b) => a + b, 0)); for (const c of g.bag) assert.ok(c.cm >= c.sp.min && c.cm <= c.sp.max); }
  assert.ok(runs.some((g) => g.rank <= 2)); assert.ok(runs.some((g) => g.rank > 1));
});
test('낚시: 계속 감기만 하면 큰 고기는 줄이 끊어지고, 너무 일찍 채면 달아난다', () => {
  let snap = 0, early = 0; for (let s = 1; s < 10; s++) { const g = new Fishing(rng(s * 37)); angler(g, .9, .5, 9); snap += g.events.filter((e) => e === 'snap').length; } assert.ok(snap > 5);
  const g = new Fishing(rng(8)); for (let i = 0; i < 60 * 200 && !g.over; i++) { g.step(DT); if (g.phase === 'idle') g.press(); else if (g.phase === 'power' && g.power > .5) g.release(); else if (g.phase === 'wait' && g.fish.some((f) => f.mood === 'nibble')) { g.release(); g.press(); g.release(); } } early = g.events.filter((e) => e === 'early').length; assert.ok(early > 0); assert.equal(g.bag.length, 0);
});
test('낚시: 모든 물고기가 사는 자리에 던져서 닿을 수 있다', () => { for (const s of SPECIES) { assert.ok(s.deep[0] < s.deep[1] && s.far[0] < s.far[1] && s.min < s.max); assert.ok(LEFT + s.far[1] * (RIGHT - LEFT) <= RIGHT); } assert.equal(new Set(SPECIES.map((s) => s.id)).size, SPECIES.length); });

function cookOne(g: Ramen, off = 0) {
  const o = g.order; g.pouring = true; while (g.ml < WATER[o.water] + off * 100) g.tick(DT); assert.ok(g.light()); assert.equal(g.add('noodle'), false); while (g.step === 'heat') g.tick(DT);
  const [s, c] = SOUP[o.taste]; for (let i = 0; i < s; i++) g.add('soup'); for (let i = 0; i < c; i++) g.add('chili'); o.extras.forEach((x) => g.add(x)); assert.equal(g.serve(), null); g.add('noodle');
  if (o.egg === 'hard') g.add('egg'); while (g.noodle < NOODLE[o.noodle] + off) { g.tick(DT); if (o.egg === 'soft' && g.noodle > NOODLE[o.noodle] - 1.5) g.add('egg'); }
  return g.serve()!;
}
test('라면집: 말대로 끓이면 모든 손님에게 100점, 다섯 분이면 끝난다', () => {
  for (let s = 1; s < 40; s++) { const g = new Ramen(rng(s * 71)); for (let i = 0; i < GUESTS; i++) { assert.equal(g.over, false); assert.equal(cookOne(g).total, 100); g.next(); } assert.ok(g.over); assert.equal(g.score, 500); }
});
test('라면집: 면이 퍼지면 점수가 깎이고 그 까닭을 말한다', () => { const g = new Ramen(rng(9)), r = cookOne(g, 1.5); assert.ok(r.total < 70); assert.ok(r.noodle < 10); assert.match(r.say, /퍼졌|국물이 많/); for (const o of makeOrders(rng(4))) assert.equal(new Set(o.extras).size, o.extras.length); });

test('지도 퀴즈: 묶음 네 개가 모두 바르고, 한 판은 겹치지 않는 열 문제다', () => {
  for (const id of PACKS) {
    const file = json(id) as { items: unknown[] }, p = readPack(file); assert.equal(p.id, id); assert.equal(p.items.length, file.items.length, `${id}: 모양이 틀린 문제가 있음`); assert.equal(new Set(p.items.map((i) => i.t === 'map' ? i.name : i.q)).size, p.items.length);
    for (let s = 1; s < 30; s++) { const q = draw(p, rng(s * 13)); assert.equal(q.length, ROUND); assert.equal(new Set(q).size, ROUND); if (p.map) assert.equal(q.filter((x) => x.t === 'map').length, 6); for (const x of q) if (x.t !== 'map') { const a = shown(x, rng(s)); assert.deepEqual([...a].sort(), [...x.a].sort()); if (x.t === 'order') assert.notDeepEqual(a, x.a); } }
    if (p.map) { const m = json(`map-${p.map}`) as GeoMap; for (const i of p.items) if (i.t === 'map') { const [x, y] = toXY(m, i.at); assert.ok(x > 0 && x < m.w && y > 0 && y < m.h, i.name); const b = toLonLat(m, x, y); assert.ok(km(b, i.at) < .01); } }
  }
  assert.throws(() => readPack({ items: [] })); assert.throws(() => readPack(null));
});
test('지도 퀴즈: 거리와 점수', () => {
  assert.ok(Math.abs(km([126.99, 37.56], [129.07, 35.18]) - 323) < 8); assert.equal(mapScore(0, 'korea'), 100); assert.equal(mapScore(200, 'korea'), 0); assert.equal(mapScore(300, 'world'), 100); assert.ok(mapScore(2000, 'world') > 40);
  assert.equal(orderScore(['a', 'b', 'c', 'd'], ['a', 'b', 'c', 'd']), 100); assert.equal(orderScore(['b', 'a', 'c', 'd'], ['a', 'b', 'c', 'd']), 50);
});
