/**
 * 3D 볼링. 위로 밀어 던지고, 미는 방향·세기로 각도·속도를 정한다.
 * 공과 핀은 물리 엔진으로 움직인다(bowl-sim.ts, cannon-es). 여기서는 그리기와 진행만 맡는다. 점수는 10프레임 표준 규칙.
 */
import { THREE, world, mat, box, canvasTex, drag, calm } from './core.ts';
import { bowlSim, BR, COM, GUT, LANE_W, LEN } from './bowl-sim.ts';
import { bowlingScore, bowlingState } from './rules.ts';
import type { GameCtx } from '../kit.ts';

export function run(c: GameCtx) {
  const w = world(c, '3D 볼링 레인', { aspect: 3 / 4, bg: 0x17131f, fog: [18, 40], env: .5 });
  // 레인 (나무 결). 옆 레인도 같은 무늬로 깔아 볼링장처럼
  const wood = canvasTex(512, (g, s) => {
    const n = 20; for (let i = 0; i < n; i++) { const l = 62 + (i * 37 % 11); g.fillStyle = `hsl(${30 + i * 13 % 6} 48% ${l}%)`; g.fillRect(i * s / n, 0, s / n, s); g.fillStyle = 'rgb(70 40 15 / .35)'; g.fillRect(i * s / n, 0, 1, s); g.fillRect(i * s / n, (i * 173) % s, s / n, 1); }
    g.fillStyle = 'rgb(90 55 25 / .1)'; for (let i = 0; i < 500; i++) g.fillRect(Math.random() * s, Math.random() * s, 1, 20 + Math.random() * 50);
  });
  wood.repeat.set(1, 6);
  const L = LEN + 3, mid = 2 - L / 2, laneM = mat(0xffffff, { map: wood, rough: .16, metal: .05 });
  const gutM = mat(0x24212b, { metal: .5, rough: .35 }), capM = mat(0x3a3344, { rough: .5 });
  const gut = new THREE.CylinderGeometry(GUT / 2, GUT / 2, L, 10, 1, true, -Math.PI / 2, Math.PI); // 반원 홈
  (gutM as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  const pitch = LANE_W + GUT * 2 + .5;
  for (const k of [-2, -1, 0, 1, 2]) {
    const x = k * pitch, lane = new THREE.Mesh(new THREE.PlaneGeometry(LANE_W, L), laneM); lane.rotation.x = -Math.PI / 2; lane.position.set(x, 0, mid); lane.receiveShadow = true; w.scene.add(lane);
    for (const s of [-1, 1]) { const g = new THREE.Mesh(gut, gutM); g.rotation.x = Math.PI / 2; g.position.set(x + s * (LANE_W / 2 + GUT / 2), 0, mid); w.scene.add(g); }
    w.scene.add(box(.5, .16, L, capM, x + pitch / 2, .02, mid, false));
  }
  // 던지는 곳 바닥, 파울 선, 화살표
  const front = new THREE.Mesh(new THREE.PlaneGeometry(12, 4), mat(0xffffff, { map: wood, rough: .3 })); front.rotation.x = -Math.PI / 2; front.position.set(0, -.002, 4); w.scene.add(front);
  const markM = new THREE.MeshBasicMaterial({ color: 0x7a2d1d });
  for (let i = -3; i <= 3; i++) { const a = new THREE.Mesh(new THREE.CircleGeometry(.035, 3, Math.PI / 2), markM); a.rotation.x = -Math.PI / 2; a.scale.y = 1.8; a.position.set(i * .13, .003, -4.5 + Math.abs(i) * .22); w.scene.add(a); }
  // 핀 뒤: 막, 위 간판(줄무늬 빛), 양쪽 옆벽
  const back = LEN + 1.9;
  w.scene.add(box(12, 3, .1, mat(0x0c0a10, { rough: 1 }), 0, .6, -back, false));
  const signTex = canvasTex(512, (g, s) => {
    const gr = g.createLinearGradient(0, 0, s, 0); gr.addColorStop(0, '#ff6a3d'); gr.addColorStop(.5, '#ffb63d'); gr.addColorStop(1, '#d8f34e'); g.fillStyle = '#231a2c'; g.fillRect(0, 0, s, s);
    g.strokeStyle = gr; g.lineWidth = 22; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(s / 2, s * 1.05, s * (.22 + i * .15), Math.PI, 0); g.stroke(); }
  }); signTex.repeat.set(5, 1);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(pitch * 5, 1.5), new THREE.MeshBasicMaterial({ map: signTex, toneMapped: false, fog: false })); sign.position.set(0, 1.42, -LEN + .35); w.scene.add(sign);
  w.scene.add(box(12, .07, .1, new THREE.MeshBasicMaterial({ color: 0xfff0d0, fog: false }), 0, .66, -LEN + .36, false));
  const wallM = mat(0x2a2233, { rough: .9 }); for (const s of [-1, 1]) w.scene.add(box(.2, 6, 30, wallM, s * 5.2, 2, -8, false));
  const ceil = new THREE.InstancedMesh(new THREE.BoxGeometry(9, .04, .12), new THREE.MeshBasicMaterial({ color: 0xffe3b8 }), 7), m4 = new THREE.Matrix4(); for (let i = 0; i < 7; i++) ceil.setMatrixAt(i, m4.makeTranslation(0, 3.2, -i * 2.7 + 1)); w.scene.add(ceil);
  const spot = new THREE.SpotLight(0xfff2dc, 26, 9, .6, .6); spot.position.set(0, 2.6, -LEN + 2.4); spot.target.position.set(0, 0, -LEN - .5); w.scene.add(spot, spot.target);
  w.sun.intensity = 1.6; const lit = (z: number) => { w.sun.position.set(1.4, 6, z + 2.6); w.sun.target.position.set(0, 0, z); }; w.scene.add(w.sun.target); // 그림자는 공·핀 둘레만 비춰 또렷하게
  const sc = w.sun.shadow.camera; sc.left = -1.6; sc.right = 1.6; sc.top = 2.4; sc.bottom = -2.4; sc.near = 1; sc.far = 14; sc.updateProjectionMatrix();

  // 공: 소용돌이 무늬 + 손가락 구멍
  const ballTex = canvasTex(256, (g, s) => { g.fillStyle = '#e8402a'; g.fillRect(0, 0, s, s); for (let i = 0; i < 26; i++) { g.strokeStyle = ['#ff8a4c', '#a81f1a', '#ffc27a'][i % 3]!; g.globalAlpha = .5; g.lineWidth = 3 + i % 5; g.beginPath(); for (let x = 0; x <= s; x += 16) g.lineTo(x, (i * 41) % s + Math.sin(x / s * Math.PI * 2 + i) * 18); g.stroke(); } g.globalAlpha = 1; g.fillStyle = '#1a0c0a'; for (const [x, y] of [[.46, .3], [.54, .3], [.5, .4]]) { g.beginPath(); g.ellipse(x! * s, y! * s, 5, 7, 0, 0, 7); g.fill(); } });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BR, 36, 24), mat(0xffffff, { map: ballTex, rough: .08, metal: .1 })); ball.castShadow = true; w.scene.add(ball);
  // 핀: 실제 옆모습을 돌려 만든다. 10개를 한 번에 그린다
  const prof = new THREE.SplineCurve([[.026, 0], [.036, .02], [.05, .06], [.0605, .115], [.053, .17], [.036, .22], [.024, .262], [.0235, .285], [.03, .325], [.0322, .348], [.026, .37], [.012, .381], [.0005, .3825]].map(([x, y]) => new THREE.Vector2(x!, y!))).getPoints(34);
  const pinGeo = new THREE.LatheGeometry(prof, 20), pc = new Float32Array(pinGeo.attributes.position!.count * 3), red = new THREE.Color(0xc9171e);
  for (let i = 0; i < pc.length / 3; i++) { const y = pinGeo.attributes.position!.getY(i), r = (y > .245 && y < .262) || (y > .278 && y < .295); pc.set(r ? [red.r, red.g, red.b] : [.93, .92, .88], i * 3); }
  pinGeo.setAttribute('color', new THREE.BufferAttribute(pc, 3)); pinGeo.translate(0, -COM, 0);
  const pinM = mat(0xffffff, { rough: .18 }); pinM.vertexColors = true;
  const pinMesh = new THREE.InstancedMesh(pinGeo, pinM, 10); pinMesh.castShadow = pinMesh.receiveShadow = true; pinMesh.frustumCulled = false; w.scene.add(pinMesh);

  let lastHit = 0;
  const sim = bowlSim((v) => { const now = performance.now(); if (now - lastHit < 70) return; lastHit = now; c.sfx(v > 1 ? 'wood' : 'tap'); });
  const P = new THREE.Vector3(), Q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1), NONE = new THREE.Vector3(0, 0, 0);
  const draw = () => { ball.position.copy(sim.ball.position); ball.quaternion.copy(sim.ball.quaternion); sim.pins.forEach((p, i) => pinMesh.setMatrixAt(i, m4.compose(P.copy(p.body.position), Q.copy(p.body.quaternion), p.gone ? NONE : ONE))); pinMesh.instanceMatrix.needsUpdate = true; };

  const rolls: number[] = [];
  let mode: 'aim' | 'roll' | 'show' = 'aim', aimX = 0, before = 10, slow = 0, met = false, gutter = false, show = 0;
  const aimLine = new THREE.Mesh(new THREE.PlaneGeometry(.03, 5).translate(0, 2.5, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .55, depthWrite: false })); aimLine.rotation.x = -Math.PI / 2; aimLine.position.y = .006; w.scene.add(aimLine);
  const place = (x: number) => { aimX = Math.max(-.4, Math.min(.4, x)); sim.hold(aimX); aimLine.position.set(aimX, .006, -.4); };
  const ready = () => { mode = 'aim'; met = gutter = false; place(aimX); aimLine.visible = true; aimLine.rotation.z = 0; };
  ready();
  const paintHud = () => { const st = bowlingState(rolls); w.stat(['프레임', `${Math.min(10, st.frame + 1)}/10`], ['공', st.ball + 1], ['점수', [...bowlingScore(rolls)].reverse().find((x) => x !== null) ?? 0]); };
  paintHud(); w.msg('아래에서 위로 밀어 던져요 · 좌우로 기울이면 각도');

  drag(c, w.cv, {
    down(x) { if (mode === 'aim') place((x - .5) * 1.2); },
    move(dx, dy) { if (mode === 'aim' && dy < -10) aimLine.rotation.z = -Math.atan2(dx, -dy) * .35; },
    up(dx, dy, ms) {
      if (mode !== 'aim' || dy > -30) return;
      const ang = Math.max(-.12, Math.min(.12, Math.atan2(dx, -dy) * .35)), speed = Math.max(5.5, Math.min(11, Math.hypot(dx, dy) / Math.max(80, ms) * 9));
      before = sim.standing(); sim.throwBall(Math.sin(ang) * speed, -Math.cos(ang) * speed, Math.max(-1, Math.min(1, dx / 200)) * -.6); mode = 'roll'; aimLine.visible = false; c.sfx('whoosh');
    },
  });

  const still = calm(), cam = new THREE.Vector3(0, 1.05, 1.9), look = new THREE.Vector3(0, .1, -5); w.camera.position.copy(cam);
  w.run((dt) => {
    if (mode === 'roll') {
      const over = sim.step(dt * (slow > 0 ? .35 : 1)); slow -= dt;
      if (!gutter && !met && sim.gutter) { gutter = true; c.sfx('wrong'); w.msg('도랑에 빠졌어요'); }
      if (!met && !gutter && sim.pins.some((p) => !p.gone && p.body.velocity.lengthSquared() > .5)) { met = true; w.shake(.5); if (!still && before === 10) slow = .9; } // 부딪히는 순간만 천천히
      if (over) {
        const left = sim.standing(), hit = before - left; rolls.push(hit); paintHud();
        const strike = hit === 10 && before === 10; w.msg(strike ? '스트라이크!' : left === 0 ? '스페어!' : `${hit}개 넘어뜨림`); c.sfx(strike ? 'boom' : left === 0 ? 'combo' : hit ? 'correct' : 'wrong'); if (strike || left === 0) c.sfx('cheer');
        if (left === 0) w.burst(P.set(0, .5, -LEN + .3), { n: strike ? 90 : 45, colors: [0xffb63d, 0xff6a3d, 0xd8f34e, 0xffffff], speed: 2.6, size: .06, up: 1.6, life: 1.5, gravity: 3 });
        mode = 'show'; show = left === 0 ? 1.5 : .7;
      }
    } else if (mode === 'show' && (show -= dt) <= 0) {
      const st = bowlingState(rolls), left = sim.standing();
      if (st.done) { const t = bowlingScore(rolls)[9] ?? 0; c.end(t, `${t}점`); return false; }
      sim.rack(st.ball === 0 || left === 0); ready();
    }
    draw();
    // 카메라: 던지기 전엔 뒤에서, 굴러가면 공을 따라가다 핀 앞에서 멈춤
    const z = sim.ball.position.z, far = mode !== 'aim' && (z < -LEN + 2.6 || sim.pit);
    if (mode === 'aim') { cam.set(aimX * .4, 1.05, 1.9); look.set(0, .1, -5); lit(-.6); }
    else { cam.set(far ? .25 : 0, far ? 1.0 : .8, Math.max(-LEN + 2.35, z + 1.9)); look.set(0, .12, far ? -LEN - .45 : z - 4); lit(Math.max(-LEN - .4, z - .4)); }
    w.camera.position.lerp(cam, Math.min(1, dt * 6)); w.camera.lookAt(look);
  });
}
