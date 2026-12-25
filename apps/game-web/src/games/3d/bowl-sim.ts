/**
 * 볼링 물리 (cannon-es, MIT). 화면 없이 돌아가서 시험할 수 있다(test/bowl-sim.test.ts). 단위는 m·kg·초.
 * 핀은 밑동 원기둥 + 공 4개로 된 실제 크기(높이 38cm). 무게와 튐은 노려 던진 공 넷 중 하나쯤이 스트라이크가 되게 맞췄다(핀 1.2kg, 공 9kg). 자리는 z가 작아질수록 멀다.
 */
import { Body, ContactMaterial, Box, Cylinder, Material, Sphere, Vec3, World } from 'cannon-es';

export const LANE_W = 1.06, LEN = 18.3, BR = 0.109, GUT = 0.24, COM = 0.147;
export const PIN_POS: [number, number][] = [[0, 0], [-.15, -.26], [.15, -.26], [-.3, -.52], [0, -.52], [.3, -.52], [-.45, -.78], [-.15, -.78], [.15, -.78], [.45, -.78]];
const STEP = 1 / 120, DECK = -LEN - .98; // 핀 자리 끝

export interface SimPin { body: Body; down: boolean; gone: boolean }

export function bowlSim(onHit: (speed: number) => void = () => {}) {
  const world = new World({ gravity: new Vec3(0, -9.82, 0), allowSleep: true }); (world.solver as unknown as { iterations: number }).iterations = 14;
  const lane = new Material('lane'), pin = new Material('pin'), ballM = new Material('ball'), pad = new Material('pad');
  const mix = (a: Material, b: Material, friction: number, restitution: number) => world.addContactMaterial(new ContactMaterial(a, b, { friction, restitution }));
  mix(lane, pin, .32, .2); mix(lane, ballM, .06, .02); mix(pin, pin, .12, .85); mix(pin, ballM, .02, .3); mix(pad, pin, .5, .1); mix(pad, ballM, .5, .05);
  const fixed = (m: Material, w: number, h: number, d: number, x: number, y: number, z: number) => { const b = new Body({ mass: 0, material: m, shape: new Box(new Vec3(w / 2, h / 2, d / 2)) }); b.position.set(x, y, z); world.addBody(b); };
  const L = 2 - DECK, mid = (2 + DECK) / 2;
  fixed(lane, LANE_W, .2, L, 0, -.1, mid);
  for (const s of [-1, 1]) {
    fixed(lane, GUT, .2, L, s * (LANE_W / 2 + GUT / 2), -.19, mid); // 도랑 바닥
    fixed(pad, .1, 1.2, L + 2, s * (LANE_W / 2 + GUT + .05), .3, mid - 1); // 옆벽
  }
  fixed(pad, 3, .2, 2, 0, -.6, DECK - 1); fixed(pad, 3, 2, .3, 0, .4, DECK - 1.2); // 뒤 구덩이와 막

  const ball = new Body({ mass: 9, material: ballM, shape: new Sphere(BR), linearDamping: .01, angularDamping: .05, allowSleep: false }); world.addBody(ball);
  const pins: SimPin[] = PIN_POS.map(() => {
    const b = new Body({ mass: 1.2, material: pin, linearDamping: .08, angularDamping: .02, sleepSpeedLimit: .12, sleepTimeLimit: .25 });
    b.addShape(new Cylinder(.05, .032, .07, 10), new Vec3(0, .035 - COM, 0));
    for (const [r, y] of [[.06, .115], [.047, .19], [.027, .265], [.032, .35]] as const) b.addShape(new Sphere(r), new Vec3(0, y - COM, 0));
    b.addEventListener('collide', (e: { contact: { getImpactVelocityAlongNormal(): number } }) => { const v = Math.abs(e.contact.getImpactVelocityAlongNormal()); if (v > .9) onHit(v); });
    world.addBody(b); return { body: b, down: false, gone: false };
  });
  const up = new Vec3(), Y = new Vec3(0, 1, 0);
  const stand = (p: SimPin, x: number, z: number) => { const b = p.body; b.position.set(x, COM, z); b.quaternion.set(0, 0, 0, 1); b.velocity.setZero(); b.angularVelocity.setZero(); b.sleep(); };
  let rolling = false, spin = 0, since = 0, pit = false, acc = 0;
  const sim = {
    ball, pins,
    get rolling() { return rolling; }, get pit() { return pit; }, get gutter() { return Math.abs(ball.position.x) > LANE_W / 2 && ball.position.y < BR - .02; },
    standing: () => pins.filter((p) => !p.down && !p.gone).length,
    /** 핀 세우기. all이면 10개 전부, 아니면 쓰러진 핀만 치우고 남은 핀은 있던 자리에 바로 세운다 */
    rack(all: boolean) {
      pins.forEach((p, i) => { if (all) { if (p.gone) world.addBody(p.body); p.gone = p.down = false; stand(p, PIN_POS[i]![0], PIN_POS[i]![1] - LEN); } else if (p.down && !p.gone) { p.gone = true; world.removeBody(p.body); } else if (!p.gone) stand(p, p.body.position.x, p.body.position.z); });
    },
    hold(x: number) { rolling = pit = false; ball.position.set(x, BR, -.2); ball.velocity.setZero(); ball.angularVelocity.setZero(); ball.quaternion.set(0, 0, 0, 1); },
    throwBall(vx: number, vz: number, sp: number) { ball.velocity.set(vx, 0, vz); ball.angularVelocity.set(vz / BR, 0, -vx / BR); spin = sp; rolling = true; pit = false; since = 0; },
    /** dt초 진행. 공이 지나가고 핀이 멈추면 true (한 번 던지기 끝) */
    step(dt: number): boolean {
      if (!rolling) return false;
      acc = Math.min(.1, acc + dt);
      while (acc >= STEP) {
        acc -= STEP; since += STEP;
        // 레인 앞쪽은 기름칠이 되어 곧게, 끝 3분의 1에서 휜다
        if (!pit && !sim.gutter && ball.position.z > DECK) ball.velocity.x += spin * STEP * (ball.position.z < -LEN * .6 ? 1.6 : .2);
        world.step(STEP);
        if (!pit && (ball.position.z < DECK - .15 || since > 9)) { pit = true; since = 0; }
      }
      for (const p of pins) {
        if (p.gone || p.down) continue; p.body.quaternion.vmult(Y, up);
        if (up.y < .8 || p.body.position.y < COM - .05) p.down = true;
      }
      const busy = pins.some((p) => !p.gone && p.body.sleepState !== Body.SLEEPING && p.body.position.z > DECK && p.body.position.y > 0);
      if (pit && since > .8 && (!busy || since > 3.2)) { rolling = false; return true; }
      return false;
    },
  };
  sim.rack(true); sim.hold(0); return sim;
}
