import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bowlSim } from '../src/games/3d/bowl-sim.ts';
import { qualityGovernor } from '../src/games/3d/rules.ts';

const roll = (x: number, vx: number, v: number, spin = 0, sim = bowlSim()) => { sim.hold(x); const a = sim.standing(); sim.throwBall(vx, -v, spin); let t = 0; while (!sim.step(1 / 60)) { t++; assert.ok(t < 1200, '20초 안에 끝나야 함'); } return { hit: a - sim.standing(), sim, sec: t / 60 }; };

test('볼링: 도랑으로 빠진 공은 핀을 못 넘어뜨리고 모두 서 있다', () => {
  assert.equal(roll(.3, .6, 7).hit, 0);
});
test('볼링: 공을 어디로 던지느냐에 따라 결과가 다르고 가운데가 많이 넘어진다', () => {
  const hits = [-.4, -.2, -.06, 0, .06, .2, .4].map((x) => roll(x, 0, 8).hit);
  console.log('자리별', hits);
  assert.ok(Math.max(...hits) >= 8, String(hits)); assert.ok(hits[0]! < 7 && hits[6]! < 7, String(hits)); assert.ok(hits.every((h) => h > 0));
});
test('볼링: 노려 던지면 스트라이크가 나올 수 있다', () => {
  let strikes = 0, all = 0; for (let x = -.12; x <= .121; x += .03) for (const vx of [-.04, .04]) { all++; if (roll(x, vx, 8).hit === 10) strikes++; }
  console.log('스트라이크', strikes, '/', all); assert.ok(strikes >= 2 && strikes < all * .7, `${strikes}/${all}`);
});
test('볼링: 두 번째 공 앞에 쓰러진 핀은 치우고 남은 핀은 그대로 서 있다', () => {
  const { sim, hit } = roll(-.35, 0, 7); sim.rack(false); assert.equal(sim.standing(), 10 - hit); assert.equal(sim.pins.filter((p) => p.gone).length, hit);
  sim.hold(.3); sim.throwBall(.6, -7, 0); let n = 0; while (!sim.step(1 / 60) && n++ < 1200); assert.equal(sim.standing(), 10 - hit);
  sim.rack(true); assert.equal(sim.standing(), 10);
});
test('화질: 빠르면 그대로, 절전 모드(늘 30fps)면 되돌리고, 느리면 낮춘다', () => {
  const run = (ms: (level: number) => number) => { const g = qualityGovernor(4); for (let i = 0; i < 900; i++) g.push(ms(g.level)); return g.level; };
  assert.equal(run(() => 16.7), 0);
  assert.equal(run(() => 33.3), 0);
  assert.equal(run((l) => [40, 28, 20, 14, 10][l]!), 2);
  assert.equal(run((l) => 90 - l * 12), 4);
});
