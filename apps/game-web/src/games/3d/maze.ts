/**
 * 3D 공 굴리기 미로 — Astray(wwwtyro, 공공 도메인 Unlicense)의 놀이 방식을 참고해 three.js 최신판으로 새로 짰다.
 * 원작 코드·그림은 쓰지 않음(물리 엔진 Box2D 대신 칸 충돌을 직접 계산). 단계마다 미로가 커진다.
 */
import { tr } from '../../ui/dom.ts';
import { THREE, world, mat, canvasTex, drag, keys, free } from './core.ts';
import { makeMaze } from './rules.ts';
import type { GameCtx } from '../kit.ts';

export function run(c: GameCtx) {
  const w = world(c, '3D 미로', { aspect: 1, bg: 0x0d1016 });
  const key = keys(c);
  const R = 0.32; // 공 반지름 (칸 1)
  const ballMat = mat(0xd8f34e, { rough: 0.25, metal: 0.3, map: canvasTex(128, (g, s) => { g.fillStyle = '#d8f34e'; g.fillRect(0, 0, s, s); g.fillStyle = '#1b1b1e'; for (let i = 0; i < 8; i++) g.fillRect(i * s / 8, 0, s / 16, s); }) });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 20), ballMat); ball.castShadow = true; w.scene.add(ball);
  const wallMat = mat(0x8f7a66, { rough: 0.8, map: canvasTex(128, (g, s) => { g.fillStyle = '#9b8670'; g.fillRect(0, 0, s, s); g.strokeStyle = '#5e4f40'; g.lineWidth = 3; for (let y = 0; y < 4; y++) { g.beginPath(); g.moveTo(0, y * s / 4); g.lineTo(s, y * s / 4); g.stroke(); for (let x = 0; x < 2; x++) { const ox = (x + (y % 2) / 2) * s / 2; g.beginPath(); g.moveTo(ox, y * s / 4); g.lineTo(ox, (y + 1) * s / 4); g.stroke(); } } }) });
  const floorTex = canvasTex(128, (g, s) => { g.fillStyle = '#2b3036'; g.fillRect(0, 0, s, s); g.fillStyle = '#323840'; g.fillRect(0, 0, s / 2, s / 2); g.fillRect(s / 2, s / 2, s / 2, s / 2); });
  const goalMat = mat(0xff5f55, { emissive: 0x661410 });
  let level = 0, grid: number[][] = [], group = new THREE.Group(), goal = new THREE.Mesh(), t0 = 0, total = 0;
  const vel = new THREE.Vector2(), acc = new THREE.Vector2();
  const lightBall = new THREE.PointLight(0xd8f34e, 4, 5); w.scene.add(lightBall);

  function build() {
    w.scene.remove(group); free(group); group = new THREE.Group(); level++;
    const n = 3 + level * 2; grid = makeMaze(n); const S = grid.length;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(S, S), mat(0xffffff, { map: floorTex.clone() })); floor.rotation.x = -Math.PI / 2; floor.position.set(S / 2 - .5, 0, S / 2 - .5); floor.receiveShadow = true;
    floor.material.map!.repeat.set(S / 2, S / 2); floor.material.map!.needsUpdate = true; group.add(floor);
    // 벽은 InstancedMesh 하나로 (휴대폰에서 가볍게)
    const cells: [number, number][] = []; grid.forEach((r, y) => r.forEach((v, x) => { if (v) cells.push([x, y]); }));
    const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), wallMat, cells.length); walls.castShadow = walls.receiveShadow = true;
    const m4 = new THREE.Matrix4(); cells.forEach(([x, y], i) => walls.setMatrixAt(i, m4.makeTranslation(x, .5, y))); group.add(walls);
    goal = new THREE.Mesh(new THREE.CylinderGeometry(.36, .36, .04, 24), goalMat); goal.position.set(S - 2, .02, S - 2); group.add(goal);
    w.scene.add(group);
    ball.position.set(1, R, 1); vel.set(0, 0);
    w.sun.position.set(S / 2 + 4, 14, S / 2 + 6); w.sun.target.position.set(S / 2, 0, S / 2); w.scene.add(w.sun.target);
    const sc = w.sun.shadow.camera; sc.left = sc.bottom = -S; sc.right = sc.top = S; sc.updateProjectionMatrix();
    t0 = performance.now(); w.msg(`${level}단계 · 빨간 구멍까지 굴려요`); c.sfx('popup');
  }
  const wall = (x: number, y: number) => grid[Math.round(y)]?.[Math.round(x)] !== 0;
  /** 공(원)과 칸 벽 충돌: 축마다 따로 밀어낸다 */
  function collide(p: THREE.Vector3) {
    const cx = Math.round(p.x), cz = Math.round(p.z);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!wall(cx + dx, cz + dz)) continue;
      const nx = Math.max(cx + dx - .5, Math.min(p.x, cx + dx + .5)), nz = Math.max(cz + dz - .5, Math.min(p.z, cz + dz + .5));
      const ox = p.x - nx, oz = p.z - nz, d = Math.hypot(ox, oz);
      if (d < R && d > 1e-6) { const k = (R - d) / d; p.x += ox * k; p.z += oz * k; const vn = (vel.x * ox + vel.y * oz) / d; if (vn < 0) { vel.x -= 1.5 * vn * ox / d; vel.y -= 1.5 * vn * oz / d; if (vn < -1.2) c.sfx('hit'); } }
    }
  }
  // 끌기 = 기울이기 (끈 방향으로 공이 굴러감)
  drag(c, w.cv, { move(dx, dy) { const m = Math.min(1, Math.hypot(dx, dy) / 60); const a = Math.atan2(dy, dx); acc.set(Math.cos(a) * m, Math.sin(a) * m); }, up() { acc.set(0, 0); } });
  build();
  w.run((dt) => {
    const kx = (key('arrowright', 'd') ? 1 : 0) - (key('arrowleft', 'a') ? 1 : 0), kz = (key('arrowdown', 's') ? 1 : 0) - (key('arrowup', 'w') ? 1 : 0);
    const ax = acc.x + kx, az = acc.y + kz;
    vel.x += ax * 14 * dt; vel.y += az * 14 * dt; vel.multiplyScalar(Math.pow(0.35, dt));
    const sp = vel.length(); if (sp > 7) vel.multiplyScalar(7 / sp);
    // 빠를 때는 잘게 나눠 움직여 벽을 뚫지 않게
    const steps = Math.ceil(sp * dt / 0.1) || 1;
    for (let i = 0; i < steps; i++) { ball.position.x += vel.x * dt / steps; ball.position.z += vel.y * dt / steps; collide(ball.position); }
    ball.rotation.z -= vel.x * dt / R; ball.rotation.x += vel.y * dt / R;
    lightBall.position.set(ball.position.x, 1.2, ball.position.z);
    w.camera.position.lerp(new THREE.Vector3(ball.position.x, 7 + level * .6, ball.position.z + 4.5), Math.min(1, dt * 4)); w.camera.lookAt(ball.position.x, 0, ball.position.z - .3);
    goal.rotation.y += dt * 2;
    const sec = (performance.now() - t0) / 1000;
    w.stat(['단계', `${level}/6`], ['시간', sec.toFixed(1)], ['누적', `${(total + sec).toFixed(0)}초`]);
    if (Math.hypot(ball.position.x - goal.position.x, ball.position.z - goal.position.z) < .3) {
      total += sec; c.sfx('win');
      if (level >= 6) { c.end(level, `6단계 모두 통과 · ${total.toFixed(0)}초`); return false; }
      build();
    }
  });
  // 포기하면 지금까지 깬 단계로 끝
  const quit = document.createElement('button'); quit.type = 'button'; quit.className = 'btn btn--line'; quit.textContent = tr('여기까지 하기');
  quit.addEventListener('click', () => c.end(level - 1, `${level - 1}단계 통과`)); c.stage.append(quit);
}
