// 오락실 3종 규칙: 씨앗을 고정한 난수와 간단한 손놀림으로 끝까지 돌려 본다
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Crane, lane, PLANE_Y, W } from '../src/games/arc/crane-rules.ts';
import { Cook, HOLD, MISSES, TIME } from '../src/games/arc/cook-rules.ts';
import { GOODS, Thief } from '../src/games/arc/thief-rules.ts';

const rng = (seed: number) => () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const DT = 1 / 60;

/** 떨어지는 것을 피하고, 아니면 가까운 학 아래로 가는 손놀림 */
function flyCrane(g: Crane, max: number) {
  for (let i = 0; i < max * 60 && !g.over; i++) {
    const bad = [...g.darts, ...g.foes.filter((f) => f.state === 'dive')].filter((d) => d.y > PLANE_Y - 130 && d.y < PLANE_Y + 20 && Math.abs(d.x - g.x) < 34)[0];
    const goal = bad ? g.x + (bad.x > g.x ? -40 : 40) * (g.x < 40 ? -1 : g.x > W - 40 ? -1 : 1) : g.stars[0]?.x ?? g.foes.find((f) => f.state !== 'wait')?.x ?? W / 2;
    g.move(g.x + Math.max(-4, Math.min(4, goal - g.x))); g.step(DT);
  }
}
test('종이학 편대: 가만히 있으면 끝나고, 움직이면 다음 판으로 간다', () => {
  for (let s = 1; s <= 8; s++) { const g = new Crane(rng(s * 97)); for (let i = 0; i < 60 * 240 && !g.over; i++) g.step(DT); assert.ok(g.over, `씨앗 ${s}`); }
  const best = Array.from({ length: 8 }, (_, s) => { const g = new Crane(rng(s * 131 + 7)); flyCrane(g, 240); return g.wave; });
  assert.ok(Math.max(...best) >= 5, `판 ${best}`); // 보너스 판(4)을 지나간다
});
test('종이학 편대: 들어오는 길은 화면 안을 지나 끊기지 않고, 비행기는 화면을 벗어나지 않는다', () => {
  for (let p = 0; p < 4; p++) for (let u = 0; u < 1; u += .02) { const [x, y] = lane(p, u), [x2, y2] = lane(p, u + .02); assert.ok(Math.hypot(x2 - x, y2 - y) < 40); assert.ok(x > -90 && x < W + 90 && y < PLANE_Y - 60); }
  const g = new Crane(); g.move(-50); assert.equal(g.x, 16); g.move(999); assert.equal(g.x, W - 16);
});
test('골목 식당: 맞는 그릇만 받고, 틀리면 콤보가 끊긴다', () => {
  const g = new Cook(rng(5)); while (!g.guests.some(Boolean)) g.step(DT);
  const i = g.guests.findIndex(Boolean), want = g.guests[i]!;
  assert.equal(g.serve(i), false);
  assert.ok(g.put(want.dish)); assert.equal(g.take(0), false); // 덜 익은 것은 못 꺼낸다
  for (let t = 0; t < TIME[want.dish] + .1; t += DT) g.step(DT);
  assert.ok(g.take(0)); assert.ok(g.serve(i)); assert.equal(g.served, 1); assert.ok(g.score >= 100);
  assert.ok(g.put('ramen')); for (let t = 0; t < TIME.ramen + HOLD + .1; t += DT) g.step(DT);
  assert.equal(g.state(0), 'burnt'); assert.ok(g.take(0)); assert.equal(g.plate, null);
});
test('골목 식당: 손님을 두면 세 분째에 끝나고, 부지런하면 새 메뉴가 모두 열린다', () => {
  const idle = new Cook(rng(3)); for (let i = 0; i < 60 * 200 && !idle.over; i++) idle.step(DT); assert.ok(idle.over); assert.equal(idle.missed, MISSES);
  const g = new Cook(rng(11)); let wait = 0;
  for (let i = 0; i < 60 * 400 && !g.over; i++) {
    g.step(DT); if (--wait > 0) continue; wait = 24; // 0.4초에 한 번 누른다
    const fit = g.guests.findIndex((x) => g.fits(x)); if (fit >= 0) { g.serve(fit); continue; }
    if (g.plate) { const to = g.guests.find((x) => x?.dish === g.plate!.dish && g.plate!.tops.every((t) => x.tops.includes(t))), t = to?.tops.find((x) => !g.plate!.tops.includes(x)); if (t) g.top(t); else g.clear(); continue; }
    const done = g.fires.findIndex((f, k) => g.state(k) === 'burnt' || (g.state(k) === 'done' && g.guests.some((x) => x?.dish === f!.dish))); if (done >= 0) { g.take(done); continue; }
    const need = g.guests.filter(Boolean).sort((a, b) => a!.left - b!.left).find((x) => g.fires.filter((f) => f?.dish === x!.dish).length < g.guests.filter((y) => y?.dish === x!.dish).length); if (need) g.put(need.dish);
  }
  assert.ok(g.served >= 20, `${g.served}그릇`); assert.equal(g.dishes().length, 5); assert.equal(g.tops().length, 4);
});
test('너구리 도둑 잡기: 이웃을 누르거나 도둑을 놓치면 물건을 잃는다', () => {
  const idle = new Thief(rng(9)); for (let i = 0; i < 60 * 60 && !idle.over; i++) idle.step(DT); assert.ok(idle.over); assert.equal(idle.goods, 0);
  const all = new Thief(rng(21)); let sorry = 0; for (let i = 0; i < 60 * 60 && !all.over; i++) { all.step(DT); all.holes.forEach((p, k) => { if (p && !p.gone && p.t > .3) all.tap(k); }); } sorry = all.events.filter((e) => e.type === 'sorry').length; assert.ok(all.over); assert.equal(sorry, GOODS); // 아무나 다 누르면 진다
});
test('너구리 도둑 잡기: 0.5초 안에 도둑만 누르면 불 꺼지는 때를 지나 오래 간다', () => {
  const g = new Thief(rng(33)); let dark = false;
  for (let i = 0; i < 60 * 120 && !g.over; i++) { g.step(DT); dark ||= g.dark; const k = g.holes.findIndex((p) => p?.thief && !p.gone && p.t > .5); if (k >= 0 && i % 12 === 0) g.tap(k); }
  assert.ok(dark); assert.ok(g.time > 60, `${g.time}`); assert.ok(g.caught > 40);
});
