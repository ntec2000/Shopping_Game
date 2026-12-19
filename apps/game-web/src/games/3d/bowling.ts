/**
 * 3D 볼링 (직접 만든 코드·모델). 위로 밀어 던지고, 미는 방향·세기로 각도·속도를 정한다.
 * 핀 충돌은 바닥 위 원(2D) 충돌로 계산하고, 세게 맞은 핀은 쓰러지는 움직임만 보여 준다. 점수는 10프레임 표준 규칙.
 */
import { THREE, world, mat, box, canvasTex, drag } from './core.ts';
import { bowlingScore, bowlingState } from './rules.ts';
import type { GameCtx } from '../kit.ts';

const LANE_W = 1.06, LEN = 18.3, BR = 0.11, PR = 0.06;
const PIN_POS: [number, number][] = [[0, 0], [-.15, -.26], [.15, -.26], [-.3, -.52], [0, -.52], [.3, -.52], [-.45, -.78], [-.15, -.78], [.15, -.78], [.45, -.78]];
interface Pin { m: THREE.Group; x: number; z: number; vx: number; vz: number; down: boolean; fall: number; ax: number; az: number; gone: boolean }

export function run(c: GameCtx) {
  const w = world(c, '3D 볼링 레인', { aspect: 3 / 4, bg: 0x0b0d12, fog: [16, 34] });
  // 레인 (나무 결)
  const wood = canvasTex(256, (g, s) => { for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#c99a62' : '#d6a86f'; g.fillRect(i * s / 16, 0, s / 16, s); } g.globalAlpha = .12; g.fillStyle = '#5a3a1a'; for (let i = 0; i < 300; i++) g.fillRect(Math.random() * s, Math.random() * s, 1, 14); g.globalAlpha = 1; });
  wood.repeat.set(1, 8);
  const lane = new THREE.Mesh(new THREE.PlaneGeometry(LANE_W, LEN + 2), mat(0xffffff, { map: wood, rough: .25, metal: .1 })); lane.rotation.x = -Math.PI / 2; lane.position.z = -LEN / 2 + 1; lane.receiveShadow = true; w.scene.add(lane);
  const gutterM = mat(0x2a2d33, { metal: .6, rough: .3 });
  for (const sx of [-1, 1]) { w.scene.add(box(.24, .04, LEN + 2, gutterM, sx * (LANE_W / 2 + .12), -.03, -LEN / 2 + 1, false)); w.scene.add(box(.06, .25, LEN + 2, mat(0x3a1f4a), sx * (LANE_W / 2 + .27), .1, -LEN / 2 + 1, false)); }
  // 화살표 표시
  const arrowM = mat(0x7a1d1d);
  for (let i = -3; i <= 3; i++) { const a = new THREE.Mesh(new THREE.ConeGeometry(.03, .12, 3), arrowM); a.rotation.x = -Math.PI / 2; a.position.set(i * .13, .002, -4.5 - Math.abs(i) * .15); w.scene.add(a); }
  w.scene.add(box(3, 1.4, .2, mat(0x15171c), 0, .5, -LEN - .9, false));
  const spot = new THREE.SpotLight(0xffffff, 40, 12, .5, .5); spot.position.set(0, 4, -LEN + 2); spot.target.position.set(0, 0, -LEN - .4); w.scene.add(spot, spot.target);
  w.sun.position.set(2, 10, -6); w.sun.target.position.set(0, 0, -10); w.scene.add(w.sun.target);
  const sc = w.sun.shadow.camera; sc.left = -3; sc.right = 3; sc.top = 12; sc.bottom = -12; sc.near = 1; sc.far = 30; sc.updateProjectionMatrix();

  // 공
  const ballTex = canvasTex(128, (g, s) => { const gr = g.createLinearGradient(0, 0, s, s); gr.addColorStop(0, '#1f3fbf'); gr.addColorStop(.5, '#6a2bd6'); gr.addColorStop(1, '#1b1f6a'); g.fillStyle = gr; g.fillRect(0, 0, s, s); g.fillStyle = '#0b0b10'; [[.45, .2], [.55, .2], [.5, .32]].forEach(([x, y]) => { g.beginPath(); g.arc(x! * s, y! * s, 5, 0, 7); g.fill(); }); });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BR, 32, 20), mat(0xffffff, { map: ballTex, rough: .15, metal: .2 })); ball.castShadow = true; w.scene.add(ball);
  // 핀 (선반 회전체)
  const prof = [[0, 0], [.03, 0], [.05, .05], [.06, .13], [.045, .22], [.025, .28], [.03, .33], [.022, .38], [0, .385]].map(([x, y]) => new THREE.Vector2(x!, y!));
  const pinGeo = new THREE.LatheGeometry(prof, 20), pinM = mat(0xf7f5ef, { rough: .25 }), neckM = mat(0xd11f2a, { rough: .3 });
  const pins: Pin[] = PIN_POS.map(([x, z]) => {
    const m = new THREE.Group(); const body = new THREE.Mesh(pinGeo, pinM); body.castShadow = true; m.add(body);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(.027, .029, .025, 16), neckM); band.position.y = .3; m.add(band);
    w.scene.add(m); return { m, x, z: z - LEN, vx: 0, vz: 0, down: false, fall: 0, ax: 0, az: 0, gone: false };
  });
  const rackPins = (all: boolean) => pins.forEach((p, i) => { if (all || !p.down) { p.x = PIN_POS[i]![0]; p.z = PIN_POS[i]![1] - LEN; p.down = false; p.gone = false; p.fall = 0; } else p.gone = true; p.vx = p.vz = 0; p.m.visible = !p.gone; p.m.rotation.set(0, 0, 0); p.m.position.set(p.x, 0, p.z); });

  const rolls: number[] = [];
  let mode: 'aim' | 'roll' | 'settle' = 'aim', bx = 0, bz = 0, vx = 0, vz = 0, spin = 0, settle = 0, gutter = false, aimX = 0, standingBefore = 10;
  const aimLine = new THREE.Mesh(new THREE.PlaneGeometry(.02, 6), new THREE.MeshBasicMaterial({ color: 0xd8f34e, transparent: true, opacity: .5 })); aimLine.rotation.x = -Math.PI / 2; aimLine.position.y = .004; w.scene.add(aimLine);
  const resetBall = () => { bx = aimX; bz = -.2; vx = vz = 0; spin = 0; gutter = false; ball.visible = true; ball.position.set(bx, BR, bz); mode = 'aim'; aimLine.visible = true; aimLine.position.set(bx, .004, bz - 3); aimLine.rotation.z = 0; };
  rackPins(true); resetBall();
  const paintHud = () => { const sc2 = bowlingScore(rolls), st = bowlingState(rolls); w.stat(['프레임', `${Math.min(10, st.frame + 1)}/10`], ['공', st.ball + 1], ['점수', [...sc2].reverse().find((x) => x !== null) ?? 0]); };
  paintHud(); w.msg('아래에서 위로 밀어 던져요 · 좌우로 기울이면 각도');

  drag(c, w.cv, {
    down(x) { if (mode !== 'aim') return; aimX = Math.max(-.4, Math.min(.4, (x - .5) * 1.2)); bx = aimX; ball.position.x = bx; aimLine.position.x = bx; },
    move(dx, dy) { if (mode !== 'aim') return; if (dy < -10) { const ang = Math.atan2(dx, -dy); aimLine.rotation.z = -ang * .35; } },
    up(dx, dy, ms) {
      if (mode !== 'aim' || dy > -30) return;
      const ang = Math.max(-.12, Math.min(.12, Math.atan2(dx, -dy) * .35)), speed = Math.max(5, Math.min(11, Math.hypot(dx, dy) / Math.max(80, ms) * 9));
      vx = Math.sin(ang) * speed; vz = -Math.cos(ang) * speed; spin = Math.max(-1, Math.min(1, dx / 200)) * -.6; mode = 'roll'; aimLine.visible = false; standingBefore = pins.filter((p) => !p.down && !p.gone).length; c.sfx('whoosh');
    },
  });

  const knock = (p: Pin, hx: number, hz: number, f: number) => { if (p.down || p.gone) return; p.vx += hx * f; p.vz += hz * f; if (f > .8) { p.down = true; const l = Math.hypot(hx, hz) || 1; p.ax = hz / l; p.az = -hx / l; c.sfx('hit'); } };
  w.run((dt) => {
    if (mode === 'roll' || mode === 'settle') {
      if (mode === 'roll') {
        vx += spin * dt * (bz < -LEN * .55 ? 1.6 : .2); // 레인 끝에서 휘어짐
        bx += vx * dt; bz += vz * dt;
        if (!gutter && Math.abs(bx) > LANE_W / 2 - BR * .3) { gutter = true; c.sfx('wrong'); w.msg('도랑에 빠졌어요'); }
        if (gutter) { bx = Math.sign(bx) * (LANE_W / 2 + .12); vx = 0; }
        ball.position.set(bx, gutter ? BR - .06 : BR, bz); ball.rotation.x -= vz * dt / BR;
        if (!gutter) for (const p of pins) { const dx = p.x - bx, dz = p.z - bz, d = Math.hypot(dx, dz); if (d < BR + PR && !p.down && !p.gone) { knock(p, dx / d, dz / d, Math.hypot(vx, vz) * 1.1); vx *= .93; vz *= .95; } }
        if (bz < -LEN - .7) { mode = 'settle'; settle = 0; ball.visible = false; }
      } else settle += dt;
      // 핀끼리 부딪힘
      for (const p of pins) { if (p.gone) continue; p.x += p.vx * dt; p.z += p.vz * dt; p.vx *= Math.pow(.2, dt); p.vz *= Math.pow(.2, dt); }
      for (let i = 0; i < 10; i++) for (let j = i + 1; j < 10; j++) {
        const a = pins[i]!, b = pins[j]!; if (a.gone || b.gone) continue; const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
        if (d < PR * 2.6 && d > 1e-4 && (a.down || b.down)) { const sp = Math.hypot(a.vx - b.vx, a.vz - b.vz); if (sp > .3) { if (a.down) knock(b, dx / d, dz / d, sp * .9); if (b.down) knock(a, -dx / d, -dz / d, sp * .9); } }
      }
      for (const p of pins) { if (p.gone) continue; if (Math.abs(p.x) > LANE_W / 2 + .05 || p.z < -LEN - .8) p.down = true; if (p.down) p.fall = Math.min(Math.PI / 2, p.fall + dt * 6); p.m.position.set(p.x, p.fall > 0 ? .05 : 0, p.z); p.m.rotation.set(p.ax * p.fall, 0, p.az * p.fall); }
      if (mode === 'settle' && settle > 1.4) {
        const standing = pins.filter((p) => !p.down && !p.gone).length, hit = standingBefore - standing; rolls.push(hit);
        const st = bowlingState(rolls); paintHud();
        w.msg(hit === 10 && standingBefore === 10 ? '스트라이크!' : standing === 0 ? '스페어!' : `${hit}개 넘어뜨림`); c.sfx(standing === 0 ? 'combo' : hit ? 'correct' : 'tap');
        if (st.done) { const sc2 = bowlingScore(rolls); c.end(sc2[9] ?? 0, `${sc2[9]}점`); return false; }
        rackPins(st.ball === 0 || standing === 0); resetBall();
      }
    }
    // 카메라: 던지기 전엔 뒤에서, 굴러가면 공을 따라가다 핀 앞에서 멈춤
    const fz = mode === 'aim' ? 1.6 : Math.max(-LEN + 3.2, bz + 2.2), fy = mode === 'aim' ? .9 : .75;
    w.camera.position.lerp(new THREE.Vector3(0, fy, fz), Math.min(1, dt * 5)); w.camera.lookAt(0, 0, w.camera.position.z - 6);
  });
}
